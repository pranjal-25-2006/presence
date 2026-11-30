import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { editShare, IDEA_TYPES, FORMATS, isoWeek } from "@/lib/brain";

type Row = typeof schema.draft.$inferSelect;
const engagement = (d: Row) => (d.data.metrics?.likes ?? 0) + 2 * (d.data.metrics?.comments ?? 0) + 3 * (d.data.metrics?.shares ?? 0);

/** Consecutive weeks (ending this week or last week) with at least one posted piece. */
export function streak(posted: Row[]) {
  const weeks = new Set(posted.filter((d) => d.postedAt).map((d) => isoWeek(d.postedAt!)));
  let n = 0;
  const d = new Date();
  if (!weeks.has(isoWeek(d))) d.setDate(d.getDate() - 7); // this week isn't over yet
  while (weeks.has(isoWeek(d))) { n++; d.setDate(d.getDate() - 7); }
  return n;
}

export type Insight = { text: string; type?: string; pillar?: string };

/** What's working, from the numbers the user entered or the APIs returned. Needs real data; says so otherwise. */
export function insightsFrom(drafts: Row[]) {
  const measured = drafts.filter((d) => d.status === "posted" && d.data.metrics && engagement(d) > 0);
  const out: Insight[] = [];
  const by = (key: (d: Row) => string, label: (k: string) => string, kind: "type" | "pillar" | "format") => {
    const groups = new Map<string, Row[]>();
    for (const d of measured) { const k = key(d); if (k) groups.set(k, [...(groups.get(k) ?? []), d]); }
    const avg = (xs: Row[]) => xs.reduce((s, d) => s + engagement(d), 0) / xs.length;
    const all = avg(measured);
    const rows = [...groups.entries()].filter(([, xs]) => xs.length >= 2).map(([k, xs]) => ({ k, n: xs.length, a: avg(xs) }));
    rows.sort((a, b) => b.a - a.a);
    const best = rows[0];
    if (best && all > 0 && best.a / all >= 1.3) {
      const comments = best.k && measured.filter((d) => key(d) === best.k).reduce((s, d) => s + (d.data.metrics?.comments ?? 0), 0) / best.n;
      out.push({
        text: `${label(best.k)} get ${(best.a / all).toFixed(1)}× your average engagement (${best.n} posts${comments ? `, ${comments.toFixed(1)} comments each` : ""}).`,
        ...(kind === "type" ? { type: best.k } : kind === "pillar" ? { pillar: best.k } : {}),
      });
    }
    return rows;
  };
  const types = by((d) => d.ideaType, (k) => `Your ${(IDEA_TYPES[k] ?? k).toLowerCase()} posts`, "type");
  const pillars = by((d) => d.pillar, (k) => `Posts about ${k}`, "pillar");
  const formats = by((d) => d.kind, (k) => `Your ${(FORMATS[k] ?? k).toLowerCase()}s`, "format");
  return { measured: measured.length, insights: out, types, pillars, formats };
}

export async function userInsights(userId: string) {
  const drafts = await db.select().from(schema.draft).where(eq(schema.draft.userId, userId));
  const posted = drafts.filter((d) => d.status === "posted");
  const edited = drafts.filter((d) => d.original && d.status !== "draft");
  const editRate = edited.length ? edited.reduce((s, d) => s + editShare(d.original, d.body), 0) / edited.length : null;
  return { drafts, posted, streak: streak(posted), editRate, ...insightsFrom(drafts) };
}

export async function scheduledThisWeek(userId: string) {
  const rows = await db.select().from(schema.draft).where(and(eq(schema.draft.userId, userId)));
  const wk = isoWeek();
  return rows.filter((d) => d.scheduledAt && isoWeek(d.scheduledAt) === wk);
}
