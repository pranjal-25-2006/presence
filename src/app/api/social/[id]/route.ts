import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { apiUser, unauthorized } from "@/lib/server";

// Stops Presence from posting to this account. (Revoking access fully is done at the platform or posting service.)
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await apiUser();
  if (!me) return unauthorized();
  await db.update(schema.socialAccount).set({ active: false })
    .where(and(eq(schema.socialAccount.id, (await params).id), eq(schema.socialAccount.userId, me.id)));
  return Response.json({ ok: true });
}
