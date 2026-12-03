import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { apiUser, bad, LimitError, loadBrain, needCredits, PLANS, projectDir, unauthorized } from "@/lib/server";
import { defaultPlan, parseBrief, sanitizePlan } from "@/lib/videoPlan";
import { templateById } from "@/lib/editTemplates";

const ASPECTS = ["4:5", "1:1", "9:16", "16:9"];
const KEEP_DAYS = 30;

/** Source videos are deleted 30 days after upload unless the user chose to keep them. */
async function sweepOldSources(userId: string) {
  const rows = await db.select().from(schema.project).where(eq(schema.project.userId, userId));
  const cutoff = Date.now() - KEEP_DAYS * 86400000;
  for (const p of rows) {
    if (p.keep || p.createdAt.getTime() > cutoff || !p.sourceFiles.length || p.status === "running") continue;
    for (const f of p.sourceFiles) fs.rmSync(path.join(projectDir(p.id), f), { force: true });
    await db.update(schema.project).set({ sourceFiles: [] }).where(eq(schema.project.id, p.id));
  }
}

export async function GET() {
  const me = await apiUser();
  if (!me) return unauthorized();
  await sweepOldSources(me.id);
  const rows = await db.select().from(schema.project).where(eq(schema.project.userId, me.id)).orderBy(desc(schema.project.createdAt));
  return Response.json({ projects: rows });
}

// Step 1: save the settings. Step 2: upload in chunks to /chunk. Step 3: POST /start.
export async function POST(req: Request) {
  const me = await apiUser();
  if (!me) return unauthorized();
  const body = await req.json().catch(() => ({}));
  const { brain, plan: tier } = await loadBrain(me);
  const tpl = templateById(body.template) ?? (body.editType === "clips" ? templateById("podcast-clips") : templateById("talking-head-pro"))!;
  const editType = tpl.kind;
  // credits are spent when the video starts rendering; check now so nobody uploads a big file for nothing
  try {
    await needCredits(me.id, editType === "clips" ? "clips" : "video");
  } catch (e) {
    if (e instanceof LimitError) return bad(e.message, 402);
    throw e;
  }
  const str = (v: unknown, n: number) => String(v ?? "").trim().slice(0, n);
  const d = (body.details && typeof body.details === "object" ? body.details : {}) as Record<string, unknown>;
  const details = {
    name: str(d.name, 40), offer: str(d.offer, 50), cta: str(d.cta, 30), handle: str(d.handle, 40), title: str(d.title, 40),
    points: (Array.isArray(d.points) ? d.points : String(d.points ?? "").split("\n")).map((p) => str(p, 60)).filter(Boolean).slice(0, 3),
  };
  const formats: string[] = Array.isArray(body.formats) ? body.formats.filter((a: string) => ASPECTS.includes(a)) : [];
  const primary = formats[0] ?? "4:5";
  const k = brain.kit;
  // the edit plan: what the user asked for in the prompt box (already understood by Pip), else read from the brief
  const base = defaultPlan({ captionStyle: k.captionStyle, lowerThird: k.lowerThird, intro: k.intro, outro: k.outro, ...tpl.plan });
  const plan = body.plan ? sanitizePlan(body.plan, base) : parseBrief(String(body.brief || ""), base).plan;
  const id = randomUUID();
  fs.mkdirSync(projectDir(id), { recursive: true });
  await db.insert(schema.project).values({
    id, userId: me.id, name: String(body.name || "Untitled video").slice(0, 120), editType,
    captionStyle: plan.captionStyle,
    language: /^(auto|[a-z]{2})$/.test(body.language) ? body.language : "auto",
    brief: String(body.brief || "").slice(0, 2000),
    aspect: primary,
    formats: Object.fromEntries(formats.filter((a) => a !== primary).map((a) => [a, "waiting"])),
    musicMood: plan.music,
    plan: plan as unknown as Record<string, unknown>,
    template: tpl.id, details,
    draftId: body.draftId ? String(body.draftId) : null,
    brand: {
      name: k.name, title: k.title, handle: k.handle, cta: k.cta, accent: k.accent, background: k.background,
      lower_third: plan.lowerThird, intro: editType !== "clips" && plan.intro, outro: editType !== "clips" && plan.outro,
      watermark: PLANS[tier].watermark,
    },
  });
  return Response.json({ id });
}
