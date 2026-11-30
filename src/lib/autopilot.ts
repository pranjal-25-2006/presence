// Weekly autopilot: once a week Pip drafts the week from the Brand Brain and pencils each draft into the
// calendar. Nothing posts until the user approves (one tap for the whole week, or one by one).
import { and, eq, gte, inArray, lte } from "drizzle-orm";
import { db, schema } from "@/db";
import { BrainData, isoWeek } from "@/lib/brain";
import { POST_TIMES } from "@/lib/client";
import { createDraft } from "@/lib/create";
import { generateIdeas } from "@/lib/actions";
import { canAutoPost, defaultTargets } from "@/lib/publish";
import { LimitError, loadBrain, Me, PlanId, saveBrain } from "@/lib/server";
import { zernioEnabled } from "@/lib/zernio";

export type Autopilot = NonNullable<BrainData["autopilot"]>;

// which weekdays to post on for N posts a week (0 = Sunday)
const SPREAD: Record<number, number[]> = { 1: [2], 2: [2, 4], 3: [1, 3, 5], 4: [1, 2, 4, 5], 5: [1, 2, 3, 4, 5], 6: [1, 2, 3, 4, 5, 6], 7: [0, 1, 2, 3, 4, 5, 6] };
// a mix of formats across the week, so it isn't five LinkedIn posts in a row
const MIX = ["linkedin", "carousel", "x", "linkedin", "quote", "instagram", "thread"];

/** Monday 00:00 and Sunday 23:59 of the week containing `d` (server local time). */
export function weekBounds(d = new Date()) {
  const start = new Date(d);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  const end = new Date(start);
  end.setDate(end.getDate() + 6);
  end.setHours(23, 59, 59, 999);
  return { start, end };
}

/** The drafts autopilot pencilled in for this week that are still waiting for the user's OK. */
export async function pendingWeek(userId: string, week = isoWeek()) {
  const rows = await db.select().from(schema.draft).where(and(eq(schema.draft.userId, userId), eq(schema.draft.status, "draft")));
  return rows.filter((d) => d.data.autopilot === week).sort((a, b) => +(a.scheduledAt ?? 0) - +(b.scheduledAt ?? 0));
}

export type WeekResult = { made: { id: string; kind: string; title: string; at: string }[]; note: string; by: "ai" | "template" };

/** Draft the rest of this week: one draft per free posting day, pencilled into the calendar (not approved). */
export async function draftWeek(me: Me, brain: BrainData, plan: PlanId, now = new Date()): Promise<WeekResult> {
  const week = isoWeek(now);
  const perWeek = Math.max(1, Math.min(7, brain.cadence || 3));
  const { end } = weekBounds(now);

  // days already holding something (scheduled, posted, or pencilled in) are left alone
  const taken = await db.select({ at: schema.draft.scheduledAt, kind: schema.draft.kind }).from(schema.draft)
    .where(and(eq(schema.draft.userId, me.id), gte(schema.draft.scheduledAt, weekBounds(now).start), lte(schema.draft.scheduledAt, end)));
  const busy = new Set(taken.map((t) => t.at!.toDateString()));
  const already = taken.length;

  // free posting days left this week (from tomorrow, or today if it's still early)
  const slots: Date[] = [];
  const d = new Date(now);
  if (d.getHours() >= 8) d.setDate(d.getDate() + 1);
  d.setHours(0, 0, 0, 0);
  for (; d <= end && slots.length + already < perWeek; d.setDate(d.getDate() + 1)) {
    if (SPREAD[perWeek].includes(d.getDay()) && !busy.has(d.toDateString())) slots.push(new Date(d));
  }
  // too few spread days left this week: use any other free day rather than under-deliver
  for (const e = new Date(now); e <= end && slots.length + already < perWeek; e.setDate(e.getDate() + 1)) {
    const day = new Date(e); day.setHours(0, 0, 0, 0);
    if (day > now && !busy.has(day.toDateString()) && !slots.some((s) => s.toDateString() === day.toDateString())) slots.push(day);
  }
  slots.sort((a, b) => +a - +b);
  if (!slots.length) {
    return { made: [], note: already >= perWeek ? `This week already has ${already} post${already === 1 ? "" : "s"} planned (you post ${perWeek} a week).` : "No days left this week. Autopilot plans next week on Monday.", by: "template" };
  }

  // ideas: this week's unused ones first, then fresh ones from the Brain
  let ideas = await db.select().from(schema.idea).where(and(eq(schema.idea.userId, me.id), eq(schema.idea.week, week), eq(schema.idea.status, "new")));
  let by: "ai" | "template" = "template";
  if (ideas.length < slots.length) {
    const r = await generateIdeas(me, brain);
    by = r.by;
    ideas = [...ideas, ...r.ideas.map((x) => ({ ...x, status: "new", createdAt: new Date() }))];
  }
  // spread across topics: take one per pillar in turn
  const byPillar = new Map<string, typeof ideas>();
  for (const i of ideas) byPillar.set(i.pillar, [...(byPillar.get(i.pillar) ?? []), i]);
  const picked: typeof ideas = [];
  while (picked.length < slots.length && [...byPillar.values()].some((xs) => xs.length)) {
    for (const xs of byPillar.values()) { const x = xs.shift(); if (x && picked.length < slots.length) picked.push(x); }
  }

  const made: WeekResult["made"] = [];
  let stopped = "";
  for (let i = 0; i < picked.length; i++) {
    const idea = picked[i];
    const kind = MIX[(already + i) % MIX.length];
    const at = new Date(slots[i]);
    at.setHours((POST_TIMES[kind] ?? POST_TIMES.linkedin).hour, 0, 0, 0);
    try {
      const id = await createDraft(me, brain, plan, kind, idea, { autopilot: week });
      await db.update(schema.draft).set({ scheduledAt: at }).where(eq(schema.draft.id, id));
      made.push({ id, kind, title: idea.title, at: at.toISOString() });
    } catch (e) {
      if (e instanceof LimitError) { stopped = e.message; break; }
      // one format failing (e.g. no AI for a carousel edit) shouldn't stop the week: try a plain post
      try {
        const id = await createDraft(me, brain, plan, "linkedin", idea, { autopilot: week });
        await db.update(schema.draft).set({ scheduledAt: at }).where(eq(schema.draft.id, id));
        made.push({ id, kind: "linkedin", title: idea.title, at: at.toISOString() });
      } catch (e2) { stopped = e2 instanceof Error ? e2.message : "Could not write a draft."; break; }
    }
  }
  const note = made.length
    ? `Drafted ${made.length} post${made.length === 1 ? "" : "s"} for this week and pencilled ${made.length === 1 ? "it" : "them"} into the calendar. Nothing posts until you approve.${stopped ? ` Stopped early: ${stopped}` : ""}`
    : stopped || "Couldn't draft anything this week.";
  return { made, note, by };
}

/** Approve every pencilled-in draft for the week: they become scheduled (and post themselves when accounts are connected). */
export async function approveWeek(me: Me, plan: PlanId, ids?: string[]) {
  let rows = await pendingWeek(me.id);
  if (ids?.length) rows = rows.filter((r) => ids.includes(r.id));
  const accounts = zernioEnabled() && canAutoPost(plan) ? await db.select().from(schema.socialAccount).where(eq(schema.socialAccount.userId, me.id)) : [];
  const now = new Date();
  let moved = 0;
  for (const d of rows) {
    // a day that already passed moves to tomorrow at the same hour
    let at = d.scheduledAt ?? new Date(now.getTime() + 86400_000);
    if (at <= now) { const t = new Date(now); t.setDate(t.getDate() + 1); t.setHours(at.getHours(), 0, 0, 0); at = t; moved++; }
    const targets = d.data.targets ?? defaultTargets(d.kind, accounts);
    const data = accounts.length && targets.length ? { ...d.data, targets, autoPost: d.data.autoPost ?? true } : d.data;
    await db.update(schema.draft).set({ status: "scheduled", scheduledAt: at, data, updatedAt: now }).where(eq(schema.draft.id, d.id));
  }
  return { approved: rows.length, moved, autoPost: accounts.length > 0, ids: rows.map((r) => r.id) };
}

export async function setAutopilot(me: Me, brain: BrainData, on: boolean) {
  brain.autopilot = { ...(brain.autopilot ?? { on }), on };
  await saveBrain(me, brain);
  return brain.autopilot;
}

/** Called by the background loop / daily cron: Monday onwards, draft the week once for everyone with autopilot on. */
export async function runAutopilot(now = new Date()) {
  const week = isoWeek(now);
  // Monday from 6am (server time) onwards
  if (now.getDay() === 1 && now.getHours() < 6) return { ran: 0 };
  const rows = await db.select({ userId: schema.brain.userId, data: schema.brain.data }).from(schema.brain);
  const due = rows.filter((r) => (r.data as BrainData).autopilot?.on && (r.data as BrainData).autopilot?.lastWeek !== week && (r.data as BrainData).onboarded);
  if (!due.length) return { ran: 0 };
  const users = await db.select().from(schema.user).where(inArray(schema.user.id, due.map((r) => r.userId)));
  let ran = 0;
  for (const u of users) {
    const me: Me = { id: u.id, email: u.email, name: u.name };
    const { brain, plan } = await loadBrain(me);
    // mark the week first, so a failure can't make it retry (and write duplicates) every minute
    brain.autopilot = { ...(brain.autopilot ?? { on: true }), lastWeek: week, lastRun: now.toISOString() };
    await saveBrain(me, brain);
    try {
      const r = await draftWeek(me, brain, plan, now);
      brain.autopilot.lastNote = r.note;
    } catch (e) {
      brain.autopilot.lastNote = `Autopilot couldn't draft this week: ${e instanceof Error ? e.message : String(e)}`;
    }
    await saveBrain(me, brain);
    ran++;
  }
  return { ran };
}
