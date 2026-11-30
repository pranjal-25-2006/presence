import fs from "node:fs";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { apiUser, loadBrain, projectDir, saveBrain, unauthorized, userDir } from "@/lib/server";

// GET: export everything we hold about you as JSON. DELETE: delete the account and every file.
export async function GET() {
  const me = await apiUser();
  if (!me) return unauthorized();
  const [brain, ideas, drafts, projects, usage] = await Promise.all([
    db.query.brain.findFirst({ where: eq(schema.brain.userId, me.id) }),
    db.select().from(schema.idea).where(eq(schema.idea.userId, me.id)),
    db.select().from(schema.draft).where(eq(schema.draft.userId, me.id)),
    db.select().from(schema.project).where(eq(schema.project.userId, me.id)),
    db.select().from(schema.usage).where(eq(schema.usage.userId, me.id)),
  ]);
  const body = JSON.stringify({ exportedAt: new Date().toISOString(), account: me, brain, ideas, drafts, videos: projects, usage }, null, 2);
  return new Response(body, { headers: { "Content-Type": "application/json", "Content-Disposition": 'attachment; filename="presence-export.json"' } });
}

export async function DELETE(req: Request) {
  const me = await apiUser();
  if (!me) return unauthorized();
  const b = await req.json().catch(() => ({}));
  if (b.confirm !== me.email) return Response.json({ error: "Type your email to confirm." }, { status: 400 });
  const projects = await db.select({ id: schema.project.id }).from(schema.project).where(eq(schema.project.userId, me.id));
  await db.delete(schema.user).where(eq(schema.user.id, me.id)); // cascades to every table
  for (const p of projects) fs.rmSync(projectDir(p.id), { recursive: true, force: true });
  fs.rmSync(userDir(me.id), { recursive: true, force: true });
  return Response.json({ ok: true });
}

// PATCH { withdrawAvatarConsent: true }
export async function PATCH(req: Request) {
  const me = await apiUser();
  if (!me) return unauthorized();
  const b = await req.json().catch(() => ({}));
  if (b.withdrawAvatarConsent) {
    const { brain } = await loadBrain(me);
    brain.consent = { ...brain.consent, avatar: undefined };
    await saveBrain(me, brain);
  }
  return Response.json({ ok: true });
}
