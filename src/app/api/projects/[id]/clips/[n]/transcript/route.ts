import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { ENGINE, enginePython, readEdits, startEdit } from "@/lib/jobs";
import { apiUser, bad, LimitError, projectDir, refundCredits, spendCredits, unauthorized } from "@/lib/server";

const run = promisify(execFile);
type Params = { params: Promise<{ id: string; n: string }> };

async function own(id: string, userId: string) {
  return db.query.project.findFirst({ where: and(eq(schema.project.id, id), eq(schema.project.userId, userId)) });
}

// GET: the clip's words with their state (kept / auto-removed / cut by you / outside the clip)
export async function GET(_req: Request, { params }: Params) {
  const me = await apiUser();
  if (!me) return unauthorized();
  const { id, n } = await params;
  const p = await own(id, me.id);
  if (!p) return bad("Video not found", 404);
  if (p.status !== "done") return bad("Wait until the video is ready.", 409);
  const dir = projectDir(id);
  if (!fs.existsSync(path.join(dir, "work", "plan.json"))) return bad("This kind of video has no speech to edit. Use the prompt box instead.", 404);
  const py = enginePython();
  if (!py) return bad("The video engine isn't set up on this server.", 500);
  try {
    const { stdout } = await run(py, [path.join(ENGINE, "transcript.py"), dir, String(Math.max(1, Number(n) | 0))], { timeout: 30000, maxBuffer: 8 * 1024 * 1024 });
    return new Response(stdout, { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
  } catch (e) {
    return bad(`Couldn't read the transcript: ${(e as Error).message.slice(0, 200)}`, 500);
  }
}

// POST { drop: number[], keep: number[], fix: { [i]: text }, start_word, end_word } -> re-renders the clip
export async function POST(req: Request, { params }: Params) {
  const me = await apiUser();
  if (!me) return unauthorized();
  const { id, n } = await params;
  const p = await own(id, me.id);
  if (!p) return bad("Video not found", 404);
  if (p.status !== "done") return bad("Wait until the video is ready.", 409);
  const num = Math.max(1, Number(n) | 0);
  const file = `clip_${String(num).padStart(2, "0")}.mp4`;
  if (readEdits(id)[file]?.state === "running") return bad("This clip is already being edited.", 409);
  if (Object.values(p.formats).includes("running")) return bad("Other formats are still rendering. Try again in a moment.", 409);
  const b = await req.json().catch(() => ({}));
  const ints = (x: unknown) => (Array.isArray(x) ? x.map(Number).filter((v) => Number.isInteger(v) && v >= 0).slice(0, 5000) : []);
  const fix: Record<string, string> = {};
  for (const [k, v] of Object.entries((b.fix && typeof b.fix === "object" ? b.fix : {}) as Record<string, unknown>).slice(0, 500)) {
    if (/^\d+$/.test(k) && typeof v === "string" && v.trim()) fix[k] = v.trim().slice(0, 40);
  }
  const start = Number(b.start_word), end = Number(b.end_word);
  if (!Number.isInteger(start) || !Number.isInteger(end) || end - start < 2) return bad("A clip needs at least a few words.");
  let receipt: string;
  try { receipt = await spendCredits(me.id, "reedit", "transcript"); }
  catch (e) { if (e instanceof LimitError) return bad(e.message, 402); throw e; }
  try {
    await startEdit(id, num, `transcript:${JSON.stringify({ drop: ints(b.drop), keep: ints(b.keep), fix, start_word: start, end_word: end })}`);
  } catch (e) { await refundCredits(receipt); throw e; }
  return Response.json({ ok: true });
}
