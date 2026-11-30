import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { apiUser, bad, unauthorized } from "@/lib/server";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await apiUser();
  if (!me) return unauthorized();
  const c = await db.query.chat.findFirst({ where: and(eq(schema.chat.id, (await params).id), eq(schema.chat.userId, me.id)) });
  return c ? Response.json({ chat: c }) : bad("Not found", 404);
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await apiUser();
  if (!me) return unauthorized();
  await db.delete(schema.chat).where(and(eq(schema.chat.id, (await params).id), eq(schema.chat.userId, me.id)));
  return Response.json({ ok: true });
}
