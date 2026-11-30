import { sourceOf } from "@/lib/videoPost";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { DraftData, Slide } from "@/db/schema";
import { lintDraft } from "@/lib/brain";
import { apiUser, bad, loadBrain, unauthorized } from "@/lib/server";

async function own(id: string, userId: string) {
  return db.query.draft.findFirst({ where: and(eq(schema.draft.id, id), eq(schema.draft.userId, userId)) });
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await apiUser();
  if (!me) return unauthorized();
  const d = await own((await params).id, me.id);
  return d ? Response.json({ draft: d }) : bad("Not found", 404);
}

const LAYOUTS = new Set(["cover", "tip", "beforeafter", "framework", "quote", "stat", "cta"]);

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await apiUser();
  if (!me) return unauthorized();
  const d = await own((await params).id, me.id);
  if (!d) return bad("Not found", 404);
  const b = await req.json().catch(() => ({}));
  const set: Partial<typeof schema.draft.$inferInsert> = { updatedAt: new Date() };
  const data: DraftData = { ...d.data };
  if (typeof b.title === "string") set.title = b.title.slice(0, 200);
  if (typeof b.body === "string") {
    set.body = b.body.slice(0, 20000);
    const { brain } = await loadBrain(me);
    const keep = (data.flags ?? []).filter((f) => f.startsWith("Confirm:"));
    data.flags = [...new Set([...keep, ...lintDraft(b.body, brain, await sourceOf(d))])];
  }
  if (Array.isArray(b.slides)) {
    data.slides = (b.slides as Slide[]).slice(0, 12).map((x) => ({
      layout: LAYOUTS.has(x.layout) ? x.layout : "tip", title: String(x.title ?? "").slice(0, 200),
      body: String(x.body ?? "").slice(0, 600), kicker: String(x.kicker ?? "").slice(0, 40),
    }));
  }
  if (b.quote && typeof b.quote.text === "string") {
    data.quote = { text: b.quote.text.slice(0, 300), attribution: String(b.quote.attribution ?? "").slice(0, 120), layout: b.quote.layout === "bigidea" ? "bigidea" : "headshot" };
  }
  if (b.aspect === "4:5" || b.aspect === "1:1") data.aspect = b.aspect;
  if (b.flagsClear === true) data.flags = [];
  if (Array.isArray(b.targets)) {
    const mine = new Set((await db.select({ id: schema.socialAccount.id }).from(schema.socialAccount).where(eq(schema.socialAccount.userId, me.id))).map((a) => a.id));
    data.targets = (b.targets as unknown[]).map(String).filter((t) => mine.has(t));
  }
  if (typeof b.autoPost === "boolean") data.autoPost = b.autoPost;
  if (b.resetPublish === true && data.publish?.status === "failed") data.publish = undefined;
  if (b.metrics && typeof b.metrics === "object") {
    const n = (v: unknown) => (v === "" || v == null ? undefined : Math.max(0, Math.round(Number(v)) || 0));
    data.metrics = { impressions: n(b.metrics.impressions), likes: n(b.metrics.likes), comments: n(b.metrics.comments), shares: n(b.metrics.shares), enteredAt: new Date().toISOString() };
  }
  if (["draft", "approved", "scheduled", "posted"].includes(b.status)) {
    set.status = b.status;
    if (b.status === "posted") set.postedAt = d.postedAt ?? new Date();
    if (b.status === "draft" || b.status === "approved") set.scheduledAt = null;
  }
  if ("scheduledAt" in b) {
    if (data.publish?.status === "failed") data.publish = undefined; // a new time is a fresh attempt
    set.scheduledAt = b.scheduledAt ? new Date(b.scheduledAt) : null;
    if (b.scheduledAt && (set.status ?? d.status) !== "posted") set.status = "scheduled";
  }
  set.data = data;
  await db.update(schema.draft).set(set).where(eq(schema.draft.id, d.id));
  return Response.json({ draft: await own(d.id, me.id) });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await apiUser();
  if (!me) return unauthorized();
  await db.delete(schema.draft).where(and(eq(schema.draft.id, (await params).id), eq(schema.draft.userId, me.id)));
  return Response.json({ ok: true });
}
