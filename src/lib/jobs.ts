import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { projectDir } from "@/lib/server";
import { defaultPlan, engineOptions, sanitizePlan } from "@/lib/videoPlan";

// Local dev job runner: one Python process per job, started from the web server.
// Production: a Redis queue (BullMQ) and render workers; the contract stays the same:
// settings.json in, status.json + result.json + out/*.mp4 out.

export const ENGINE = path.resolve(process.cwd(), process.env.ENGINE_DIR || "engine");
export function enginePython() {
  const candidates = [
    process.env.ENGINE_PYTHON,
    path.join(ENGINE, ".venv", "Scripts", "python.exe"),
    path.join(ENGINE, ".venv", "bin", "python"),
  ].filter(Boolean) as string[];
  return candidates.find((p) => fs.existsSync(p));
}

export const ASPECT_DIR = (a: string) => a.replace(":", "x"); // 9:16 -> 9x16

export type Status = { stage: string; stages: string[]; state: string; error?: string; clips?: number };

export function readStatus(id: string): Status | null {
  try {
    return JSON.parse(fs.readFileSync(path.join(projectDir(id), "status.json"), "utf8"));
  } catch {
    return null;
  }
}

function run(id: string, args: string[], onExit: (code: number) => void) {
  const py = enginePython();
  const dir = projectDir(id);
  const log = fs.openSync(path.join(dir, "job.log"), "a");
  if (!py) {
    fs.writeSync(log, "No Python found for the video engine. Set ENGINE_PYTHON in .env.local.\n");
    onExit(127);
    return;
  }
  const child = spawn(py, args, {
    cwd: ENGINE,
    env: { ...process.env, PYTHONIOENCODING: "utf-8" },
    stdio: ["ignore", log, log],
    windowsHide: true,
  });
  child.on("error", () => onExit(1));
  child.on("exit", (code) => onExit(code ?? 1));
}

export async function startJob(id: string) {
  const p = await db.query.project.findFirst({ where: eq(schema.project.id, id) });
  if (!p || !p.sourceFiles?.length) throw new Error("project has no video");
  const dir = projectDir(id);
  const videos = p.sourceFiles.map((f) => path.join(dir, f));
  const settings = {
    videos, video: videos[0], language: p.language, style: p.captionStyle, brief: p.brief,
    edit_type: p.editType === "talking_pro" ? "talking" : p.editType, details: p.details ?? {}, aspect: p.aspect,
    music_mood: p.musicMood, brand: p.brand, music: null,
    reference: p.referenceFile ? path.join(dir, p.referenceFile) : null,
    // exact settings from the user's edit plan (prompt box): options, hook, length, clip count
    ...(p.plan ? engineOptions(sanitizePlan(p.plan, defaultPlan())) : {}),
  };
  fs.writeFileSync(path.join(dir, "settings.json"), JSON.stringify(settings));
  await db.update(schema.project).set({ status: "running", stage: "Starting", error: null, updatedAt: new Date() })
    .where(eq(schema.project.id, id));
  if (!enginePython()) {
    await db.update(schema.project).set({ status: "failed", stage: "Failed", error: "Video editing isn't switched on for this site yet.", updatedAt: new Date() })
      .where(eq(schema.project.id, id));
    return;
  }
  run(id, [path.join(ENGINE, "run_project.py"), dir, path.join(dir, "settings.json")], (code) => void finishJob(id, code));
}

/** Render the other aspect ratios from the same edit, one after another. */
async function renderFormats(id: string, only?: number) {
  const p = await db.query.project.findFirst({ where: eq(schema.project.id, id) });
  if (!p) return;
  const todo = Object.keys(p.formats ?? {}).filter((a) => a !== p.aspect);
  const next = async (i: number) => {
    if (i >= todo.length) return;
    const a = todo[i];
    await setFormat(id, a, "running");
    run(id, [path.join(ENGINE, "render_format.py"), projectDir(id), a, ...(only ? [String(only)] : [])], async (code) => {
      await setFormat(id, a, code === 0 ? "done" : "failed");
      await next(i + 1);
    });
  };
  await next(0);
}

async function setFormat(id: string, aspect: string, state: string) {
  const p = await db.query.project.findFirst({ where: eq(schema.project.id, id) });
  if (!p) return;
  await db.update(schema.project).set({ formats: { ...p.formats, [aspect]: state }, updatedAt: new Date() }).where(eq(schema.project.id, id));
}

// ---- chat edits on one clip
export type EditState = { state: string; message?: string; replies?: string[]; updated?: number };

export function readEdits(id: string): Record<string, EditState> {
  const dir = path.join(projectDir(id), "edits");
  const out: Record<string, EditState> = {};
  try {
    for (const f of fs.readdirSync(dir)) {
      if (f.endsWith(".json")) out[f.replace(".json", ".mp4")] = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8"));
    }
  } catch {
    /* no edits yet */
  }
  return out;
}

export async function startEdit(id: string, clipNumber: number, message: string) {
  const dir = projectDir(id);
  const edits = path.join(dir, "edits");
  fs.mkdirSync(edits, { recursive: true });
  const name = `clip_${String(clipNumber).padStart(2, "0")}`;
  const msgFile = path.join(edits, `${name}.msg.txt`);
  fs.writeFileSync(msgFile, message, "utf8");
  fs.writeFileSync(path.join(edits, `${name}.json`), JSON.stringify({ state: "running", message, updated: Date.now() / 1000 }));
  run(id, [path.join(ENGINE, "edit_clip.py"), dir, String(clipNumber), msgFile], async () => {
    await syncClipFromResult(id, `${name}.mp4`);
    await renderFormats(id, clipNumber);
  });
}

async function syncClipFromResult(id: string, file: string) {
  try {
    const result = JSON.parse(fs.readFileSync(path.join(projectDir(id), "result.json"), "utf8"));
    const c = result.clips.find((x: { file: string }) => x.file === file);
    if (!c) return;
    await db.update(schema.clip)
      .set({ hook: c.hook, seconds: c.seconds, meta: { style: c.style, broll: c.broll, sfx: c.sfx, planner: result.planner } })
      .where(and(eq(schema.clip.projectId, id), eq(schema.clip.file, file)));
  } catch {
    /* result missing: the edit failed and its state file says why */
  }
}

async function finishJob(id: string, code: number) {
  const dir = projectDir(id);
  const st = readStatus(id);
  if (code !== 0 || st?.state !== "done") {
    await db.update(schema.project)
      .set({ status: "failed", stage: st?.stage ?? "Failed", error: st?.error ?? "The editor stopped unexpectedly. Try again, or upload a different file.", updatedAt: new Date() })
      .where(eq(schema.project.id, id));
    return;
  }
  const result = JSON.parse(fs.readFileSync(path.join(dir, "result.json"), "utf8"));
  await db.delete(schema.clip).where(eq(schema.clip.projectId, id));
  let i = 0;
  for (const c of result.clips) {
    await db.insert(schema.clip).values({
      id: randomUUID(), projectId: id, idx: i++, file: c.file, hook: c.hook, title: c.title, why: c.why,
      seconds: c.seconds, meta: { style: c.style, broll: c.broll, sfx: c.sfx, planner: result.planner },
    });
  }
  await db.update(schema.project)
    .set({ status: "done", stage: "Done", durationSec: result.duration, updatedAt: new Date() })
    .where(eq(schema.project.id, id));
  await renderFormats(id);
}

/** The transcript of a finished project as plain text (for posts, quotes and mining). */
export function transcriptText(id: string): string {
  try {
    const w = JSON.parse(fs.readFileSync(path.join(projectDir(id), "work", "words.json"), "utf8")).words as { w: string }[];
    return w.map((x) => x.w).join(" ").replace(/\s+([,.!?])/g, "$1");
  } catch {
    return "";
  }
}

/** A JSON file the engine wrote for a project (plan.json and words.json in work/), or null. */
export function readWorkJson(id: string, name: string): unknown {
  if (!["plan.json", "words.json", "render.json"].includes(name)) return null;
  try {
    return JSON.parse(fs.readFileSync(path.join(projectDir(id), "work", name), "utf8"));
  } catch {
    return null;
  }
}
