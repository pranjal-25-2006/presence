import { randomUUID } from "node:crypto";
import { count, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { MAX_COMMENTS, reviewComments, reviewProject } from "@/lib/review";
import { bad } from "@/lib/server";

// The reviewer's side: anyone with the link can watch and leave a note at a moment. No account.
type Params = { params: Promise<{ token: string }> };

export async function GET(_req: Request, { params }: Params) {
  const p = await reviewProject((await params).token);
  if (!p) return bad("This review link is off or doesn't exist.", 404);
  const comments = (await reviewComments(p.id)).map(({ id, clipIdx, atSec, name, body, done, createdAt }) => ({ id, clipIdx, atSec, name, body, done, createdAt }));
  return Response.json({ comments }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request, { params }: Params) {
  const p = await reviewProject((await params).token);
  if (!p) return bad("This review link is off or doesn't exist.", 404);
  const b = await req.json().catch(() => ({}));
  const body = typeof b.body === "string" ? b.body.trim().slice(0, 1000) : "";
  if (!body) return bad("Write a comment first.");
  const [{ n }] = await db.select({ n: count() }).from(schema.reviewComment).where(eq(schema.reviewComment.projectId, p.id));
  if (n >= MAX_COMMENTS) return bad("This video has as many comments as it can take.", 429);
  const clips = await db.select({ idx: schema.clip.idx }).from(schema.clip).where(eq(schema.clip.projectId, p.id));
  const clipIdx = clips.some((c) => c.idx === b.clip) ? (b.clip as number) : (clips[0]?.idx ?? 0);
  const at = typeof b.at === "number" && isFinite(b.at) ? Math.max(0, Math.min(36000, b.at)) : 0;
  const name = typeof b.name === "string" ? b.name.trim().slice(0, 60) : "";
  const row = { id: randomUUID(), projectId: p.id, clipIdx, atSec: at, name, body };
  await db.insert(schema.reviewComment).values(row);
  return Response.json({ comment: { ...row, done: false, createdAt: new Date() } });
}
