import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { newReviewToken, reviewComments } from "@/lib/review";
import { apiUser, bad, unauthorized } from "@/lib/server";

// The owner's side of "Share for review": turn the link on or off, read and tick off comments.
type Params = { params: Promise<{ id: string }> };
async function own(id: string, userId: string) {
  return db.query.project.findFirst({ where: and(eq(schema.project.id, id), eq(schema.project.userId, userId)) });
}

export async function GET(_req: Request, { params }: Params) {
  const me = await apiUser();
  if (!me) return unauthorized();
  const p = await own((await params).id, me.id);
  if (!p) return bad("Video not found", 404);
  return Response.json({ token: p.reviewToken, comments: await reviewComments(p.id) }, { headers: { "Cache-Control": "no-store" } });
}

// POST: switch the link on (keeps the same link if it is already on)
export async function POST(_req: Request, { params }: Params) {
  const me = await apiUser();
  if (!me) return unauthorized();
  const p = await own((await params).id, me.id);
  if (!p) return bad("Video not found", 404);
  if (p.status !== "done") return bad("Share it once the video is ready.", 409);
  const token = p.reviewToken ?? newReviewToken();
  if (!p.reviewToken) await db.update(schema.project).set({ reviewToken: token }).where(eq(schema.project.id, p.id));
  return Response.json({ token });
}

// DELETE: switch the link off. Comments stay; a new link is different from the old one.
export async function DELETE(_req: Request, { params }: Params) {
  const me = await apiUser();
  if (!me) return unauthorized();
  const p = await own((await params).id, me.id);
  if (!p) return bad("Video not found", 404);
  await db.update(schema.project).set({ reviewToken: null }).where(eq(schema.project.id, p.id));
  return Response.json({ ok: true });
}

// PATCH { comment, done }: tick a comment off, or { comment, remove: true } to delete it
export async function PATCH(req: Request, { params }: Params) {
  const me = await apiUser();
  if (!me) return unauthorized();
  const p = await own((await params).id, me.id);
  if (!p) return bad("Video not found", 404);
  const b = await req.json().catch(() => ({}));
  if (typeof b.comment !== "string") return bad("Which comment?");
  const where = and(eq(schema.reviewComment.id, b.comment), eq(schema.reviewComment.projectId, p.id));
  if (b.remove === true) await db.delete(schema.reviewComment).where(where);
  else await db.update(schema.reviewComment).set({ done: !!b.done }).where(where);
  return Response.json({ ok: true });
}
