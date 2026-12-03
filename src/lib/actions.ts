import { sourceOf } from "@/lib/videoPost";
// Actions shared by the API routes and by Pip (the assistant), so both behave exactly the same.
import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, gte, isNull } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Slide } from "@/db/schema";
import { aiCarouselEdit, aiEnabled, aiIdeas, aiRewrite, aiVideoEdit } from "@/lib/ai";
import { BrainData, IDEA_TYPES, isoWeek, lintDraft } from "@/lib/brain";
import { POST_TIMES } from "@/lib/client";
import { videoEdits, videoStartEdit } from "@/lib/video";
import { canAutoPost, defaultTargets } from "@/lib/publish";
import { LimitError, Me, PlanId, refundCredits, saveBrain, spendCredits } from "@/lib/server";
import type { CreditAction } from "@/lib/plans";
import { templateIdeas } from "@/lib/templates";
import { zernioEnabled } from "@/lib/zernio";

export class ActionError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

/** Spends credits for an action, as an ActionError (402) when there aren't enough. */
export async function charge(userId: string, action: CreditAction, detail = "") {
  try { return await spendCredits(userId, action, detail); }
  catch (e) { if (e instanceof LimitError) throw new ActionError(e.message, 402); throw e; }
}

/** Runs paid work: credits come back if it fails. */
export async function paid<T>(userId: string, action: CreditAction, detail: string, work: () => Promise<T>): Promise<T> {
  const receipt = await charge(userId, action, detail);
  try { return await work(); }
  catch (e) { await refundCredits(receipt); throw e; }
}

// ------------------------------------------------------------- ideas
type IdeaIn = { title: string; hook: string; angle: string; pillar: string; type: string; format?: string };

export async function saveIdeas(userId: string, ideas: IdeaIn[], source: string) {
  const week = isoWeek();
  const rows = ideas.map((x) => ({
    id: randomUUID(), userId, week, source, title: x.title.slice(0, 200), hook: x.hook.slice(0, 400), angle: x.angle.slice(0, 1000),
    pillar: x.pillar.slice(0, 120), type: x.type in IDEA_TYPES ? x.type : "lesson", format: x.format ?? "linkedin",
  }));
  if (rows.length) await db.insert(schema.idea).values(rows);
  return rows;
}

export async function generateIdeas(me: Me, brain: BrainData, focus = "", extra = "", count = 12, onlyNew = false, free = false) {
  if (!aiEnabled()) {
    if (!brain.pillars.length && !brain.opinions.length && !brain.wins.length && !brain.story) {
      throw new ActionError("Add a few topics, opinions or wins to your brand profile first: ideas are built from them.");
    }
    const had = new Set((await db.select({ t: schema.idea.title }).from(schema.idea).where(eq(schema.idea.userId, me.id))).map((r) => r.t));
    let seeds = templateIdeas(brain, 60);
    const fresh = seeds.filter((s) => !had.has(s.title));
    seeds = (fresh.length || onlyNew ? fresh : seeds).slice(0, count);
    if (focus) {
      const f = focus.toLowerCase();
      const match = seeds.filter((s) => `${s.title} ${s.angle} ${s.pillar}`.toLowerCase().includes(f));
      seeds = match.length ? match : seeds;
    }
    return { ideas: await saveIdeas(me.id, seeds, "brain"), by: "template" as const };
  }
  const recent = (await db.select({ t: schema.idea.title }).from(schema.idea).where(eq(schema.idea.userId, me.id))
    .orderBy(desc(schema.idea.createdAt)).limit(40)).map((r) => r.t);
  const write = () => aiIdeas(me.id, brain, focus ? Math.min(6, count) : count, [
    focus ? `Focus every idea on: ${focus}` : "", extra,
    recent.length ? `Do not repeat these recent ideas:\n${recent.map((t) => `- ${t}`).join("\n")}` : "",
  ].filter(Boolean).join("\n"));
  // the small daily set on paid plans is included; asking for a batch costs credits
  const ideas = free ? await write() : await paid(me.id, "ideas", focus.slice(0, 80), write);
  return { ideas: await saveIdeas(me.id, ideas, "ai"), by: "ai" as const };
}

// ------------------------------------------------------------- plain-words edits on a draft
const EMOJI = /\p{Extended_Pictographic}️?/gu;

/** Edits that need no AI. Returns null when the instruction needs AI. */
export function ruleEdit(body: string, instruction: string): { body: string; note: string } | null {
  const t = instruction.toLowerCase();
  if (/(no|remove|without|drop).*hashtag/.test(t)) return { body: body.replace(/(^|\s)#[\p{L}\p{N}_]+/gu, "").replace(/[ \t]+\n/g, "\n").trim(), note: "Removed hashtags." };
  if (/(no|remove|without|drop).*emoji/.test(t)) return { body: body.replace(EMOJI, "").replace(/ {2,}/g, " ").trim(), note: "Removed emoji." };
  if (/(no|remove|fewer|without).*(em.?dash|dash)/.test(t)) {
    return { body: body.replace(/\s*—\s*/g, ". ").replace(/\.\s+([a-z])/g, (_m, c: string) => ". " + c.toUpperCase()), note: "Replaced em dashes." };
  }
  if (/(more|add).*(space|line break|white ?space)|(break|split).*lines?/.test(t)) return { body: body.replace(/([.!?])\s+(?=[A-Z])/g, "$1\n\n"), note: "One sentence per line." };
  return null;
}

export async function editDraft(me: Me, brain: BrainData, draftId: string, instruction: string) {
  const d = await db.query.draft.findFirst({ where: and(eq(schema.draft.id, draftId), eq(schema.draft.userId, me.id)) });
  if (!d) throw new ActionError("Draft not found", 404);
  const ins = instruction.trim().slice(0, 300);
  if (!ins) throw new ActionError("Say what to change, for example \"shorter\" or \"add a personal story\".");
  const data = { ...d.data, edits: [...(d.data.edits ?? []), { at: new Date().toISOString(), instruction: ins }].slice(-30) };

  // carousels: edit the slides themselves when the instruction is about slides
  if (d.kind === "carousel" && /\b(slide|slides|cover|swipe|carousel)\b/i.test(ins)) {
    if (!aiEnabled()) throw new ActionError("Changing slides by describing it needs AI writing, which isn't switched on yet. You can still edit each slide's text directly.", 503);
    const r = await paid(me.id, "rewrite", "slides", () => aiCarouselEdit(me.id, brain, d.data.slides ?? [], ins));
    const slides: Slide[] = r.slides.map((s) => ({ ...s, kicker: s.kicker ?? "" }));
    await db.update(schema.draft).set({ data: { ...data, slides }, updatedAt: new Date() }).where(eq(schema.draft.id, d.id));
    return { body: d.body, slides, note: "Updated the slides.", flags: data.flags ?? [] };
  }
  let r = ruleEdit(d.body, ins);
  if (!r) {
    if (!aiEnabled()) throw new ActionError(`"${ins}" needs AI writing, which isn't switched on yet. Pip can still: remove hashtags, remove emoji, remove em dashes, add line breaks.`, 503);
    r = await paid(me.id, "rewrite", d.kind, () => aiRewrite(me.id, brain, d.kind, d.body, ins));
  }
  const keep = (data.flags ?? []).filter((f) => f.startsWith("Confirm:"));
  data.flags = [...new Set([...keep, ...lintDraft(r.body, brain, await sourceOf(d))])];
  await db.update(schema.draft).set({ body: r.body, data, updatedAt: new Date() }).where(eq(schema.draft.id, d.id));
  return { body: r.body, note: r.note, flags: data.flags };
}

// ------------------------------------------------------------- chat edits on a video
export async function editVideo(me: Me, brain: BrainData, projectId: string, clipNumber: number, message: string) {
  const p = await db.query.project.findFirst({ where: and(eq(schema.project.id, projectId), eq(schema.project.userId, me.id)) });
  if (!p) throw new ActionError("Video not found", 404);
  if (p.status !== "done") throw new ActionError("Wait until the video is ready.", 409);
  const file = `clip_${String(clipNumber).padStart(2, "0")}.mp4`;
  const c = await db.query.clip.findFirst({ where: and(eq(schema.clip.projectId, projectId), eq(schema.clip.file, file)) });
  if (!c) throw new ActionError("Clip not found", 404);
  if ((await videoEdits(projectId))[file]?.state === "running") throw new ActionError("This clip is already being edited.", 409);
  if (Object.values(p.formats).includes("running")) throw new ActionError("Other formats are still rendering. Try again in a moment.", 409);
  const msg = message.trim().slice(0, 500);
  if (!msg) throw new ActionError("Tell the editor what to change.");
  // free-form requests are translated into commands the editor understands; the rules handle the rest
  let commands = msg;
  let reply: string | undefined;
  // (footage edits have their own small command set, read by engine/edit_reel.py directly)
  if (aiEnabled() && !["promo", "launch", "montage", "travel"].includes(p.editType)) {
    try {
      const r = await aiVideoEdit(me.id, brain, msg);
      if (r.commands.length) commands = r.commands.join(", ");
      reply = r.reply;
    } catch { /* fall back to the rules */ }
  }
  await paid(me.id, "reedit", "chat", () => videoStartEdit(projectId, clipNumber, commands));
  return { commands, reply };
}

// ------------------------------------------------------------- queue: "post N times a week"
const SPREAD: Record<number, number[]> = { 1: [2], 2: [2, 4], 3: [1, 3, 5], 4: [1, 2, 4, 5], 5: [1, 2, 3, 4, 5], 6: [1, 2, 3, 4, 5, 6], 7: [0, 1, 2, 3, 4, 5, 6] };

export async function autofill(me: Me, brain: BrainData, plan: PlanId, perWeekIn: number) {
  const perWeek = Math.max(1, Math.min(7, Number(perWeekIn) || 3));
  const accounts = zernioEnabled() && canAutoPost(plan) ? await db.select().from(schema.socialAccount).where(eq(schema.socialAccount.userId, me.id)) : [];
  if (brain.cadence !== perWeek) { brain.cadence = perWeek; await saveBrain(me, brain); }
  const approved = await db.select().from(schema.draft)
    .where(and(eq(schema.draft.userId, me.id), eq(schema.draft.status, "approved"), isNull(schema.draft.scheduledAt)))
    .orderBy(asc(schema.draft.createdAt));
  if (!approved.length) throw new ActionError("No approved drafts to schedule. Approve a few first.");
  const taken = await db.select({ at: schema.draft.scheduledAt }).from(schema.draft)
    .where(and(eq(schema.draft.userId, me.id), gte(schema.draft.scheduledAt, new Date())));
  const busyDays = new Set(taken.map((t) => t.at!.toDateString()));
  const days = SPREAD[perWeek];
  const placed: { id: string; at: string }[] = [];
  const d = new Date();
  d.setDate(d.getDate() + 1);
  for (let i = 0; i < 70 && placed.length < approved.length; i++, d.setDate(d.getDate() + 1)) {
    if (!days.includes(d.getDay()) || busyDays.has(d.toDateString())) continue;
    const draft = approved[placed.length];
    const at = new Date(d);
    at.setHours((POST_TIMES[draft.kind] ?? POST_TIMES.linkedin).hour, 0, 0, 0);
    // with connected accounts, queued drafts post themselves
    const targets = draft.data.targets ?? defaultTargets(draft.kind, accounts);
    const data = accounts.length && targets.length ? { ...draft.data, targets, autoPost: draft.data.autoPost ?? true } : draft.data;
    await db.update(schema.draft).set({ scheduledAt: at, status: "scheduled", data, updatedAt: new Date() }).where(eq(schema.draft.id, draft.id));
    busyDays.add(d.toDateString());
    placed.push({ id: draft.id, at: at.toISOString() });
  }
  return placed;
}
