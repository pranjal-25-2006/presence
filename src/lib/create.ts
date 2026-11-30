import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { DraftData } from "@/db/schema";
import { AiOff, aiCarousel, aiEnabled, aiWrite, WRITER } from "@/lib/ai";
import { BrainData, lintDraft } from "@/lib/brain";
import { checkLimit, Me, PlanId, recordUsage } from "@/lib/server";
import { templateCarousel, templatePost } from "@/lib/templates";

export type IdeaLike = { id?: string; title: string; hook: string; angle: string; type: string; pillar: string; format?: string };

export const TEXT_KINDS = ["linkedin", "x", "thread", "instagram", "script"];
export const ALL_KINDS = [...TEXT_KINDS, "carousel", "quote"];

const meterOf = (kind: string) => (kind === "carousel" ? "carousel" : kind === "quote" ? "quote" : kind === "script" ? null : "post");

/** Writes a new draft in any format from an idea: AI in their voice when connected, else a template from their own words. */
export async function createDraft(me: Me, brain: BrainData, plan: PlanId, kind: string, idea: IdeaLike, extra: Partial<DraftData> = {}) {
  const meter = meterOf(kind);
  if (meter) await checkLimit(me.id, plan, meter);
  const ai = aiEnabled();
  let body = "";
  let data: DraftData = { ...extra };
  let title = idea.title;

  if (kind === "carousel") {
    const r = ai ? await aiCarousel(me.id, brain, idea) : templateCarousel(idea, brain);
    data = { ...data, slides: r.slides.map((s) => ({ ...s, kicker: s.kicker ?? "" })), aspect: "4:5", writtenBy: ai ? WRITER : "template" };
    body = r.caption;
  } else if (kind === "quote") {
    const text = extra.quote?.text || idea.hook || idea.title;
    data = { ...data, quote: { text, layout: extra.quote?.layout ?? (brain.kit.headshot ? "headshot" : "bigidea"), attribution: extra.quote?.attribution }, aspect: "4:5", writtenBy: "you" };
    body = text;
    title = title || text.slice(0, 60);
  } else {
    if (ai) {
      const r = await aiWrite(me.id, brain, kind, idea);
      body = r.body;
      data = { ...data, hooks: r.hooks.slice(0, 3), writtenBy: WRITER, check: r.check, flags: [...r.claims.map((c) => `Confirm: ${c}`)] };
    } else {
      const r = templatePost(kind, idea, brain);
      body = r.body;
      data = { ...data, hooks: r.hooks, writtenBy: "template" };
    }
  }
  data.flags = [...new Set([...(data.flags ?? []), ...lintDraft(body, brain), ...(data.check?.issues ?? [])])];

  const id = randomUUID();
  await db.insert(schema.draft).values({
    id, userId: me.id, ideaId: idea.id ?? null, kind, title: title.slice(0, 200), body, original: body, data,
    pillar: idea.pillar ?? "", ideaType: idea.type ?? "",
  });
  if (idea.id) await db.update(schema.idea).set({ status: "used" }).where(and(eq(schema.idea.id, idea.id), eq(schema.idea.userId, me.id)));
  if (meter) await recordUsage(me.id, meter, kind);
  return id;
}

export function aiOffMessage(e: unknown) {
  return e instanceof AiOff ? e.message : e instanceof Error ? e.message : "Something went wrong.";
}
