import { hookScore } from "@/lib/hookScore";
import { clipTranscript } from "@/lib/videoPost";
import fs from "node:fs";
import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { readEdits, readStatus } from "@/lib/jobs";
import { apiUser, bad, projectDir, unauthorized } from "@/lib/server";

async function own(id: string, userId: string) {
  return db.query.project.findFirst({ where: and(eq(schema.project.id, id), eq(schema.project.userId, userId)) });
}

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await apiUser();
  if (!me) return unauthorized();
  const p = await own((await params).id, me.id);
  if (!p) return bad("Video not found", 404);
  const rows = await db.select().from(schema.clip).where(eq(schema.clip.projectId, p.id)).orderBy(asc(schema.clip.idx));
  // each clip's hook score (rules about the opening, not a view prediction)
  const clips = p.status === "done" ? await Promise.all(rows.map(async (c) => ({ ...c, score: hookScore(await clipTranscript(p.id, c.idx + 1), c.seconds, c.hook) }))) : rows;
  return Response.json({ project: p, live: readStatus(p.id), clips, edits: readEdits(p.id) });
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await apiUser();
  if (!me) return unauthorized();
  const p = await own((await params).id, me.id);
  if (!p) return bad("Video not found", 404);
  const b = await req.json().catch(() => ({}));
  const set: Partial<typeof schema.project.$inferInsert> = { updatedAt: new Date() };
  if (typeof b.keep === "boolean") set.keep = b.keep;
  if (typeof b.name === "string") set.name = b.name.slice(0, 120);
  await db.update(schema.project).set(set).where(eq(schema.project.id, p.id));
  return Response.json({ ok: true });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await apiUser();
  if (!me) return unauthorized();
  const p = await own((await params).id, me.id);
  if (!p) return bad("Video not found", 404);
  if (p.status === "running") return bad("Wait until the edit finishes before deleting.", 409);
  await db.delete(schema.project).where(eq(schema.project.id, p.id));
  fs.rmSync(projectDir(p.id), { recursive: true, force: true });
  return Response.json({ ok: true });
}
