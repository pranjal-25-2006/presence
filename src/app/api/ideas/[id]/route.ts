import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { apiUser, bad, unauthorized } from "@/lib/server";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await apiUser();
  if (!me) return unauthorized();
  const { id } = await params;
  const body = await req.json().catch(() => ({}));
  if (!["new", "used", "dismissed"].includes(body.status)) return bad("status must be new, used or dismissed");
  await db.update(schema.idea).set({ status: body.status }).where(and(eq(schema.idea.id, id), eq(schema.idea.userId, me.id)));
  return Response.json({ ok: true });
}
