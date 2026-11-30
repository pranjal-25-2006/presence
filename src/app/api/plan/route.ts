import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { apiUser, bad, PLANS, unauthorized } from "@/lib/server";

// Development only: switch plan without paying, to test limits. Real upgrades go through
// Razorpay (India) or a merchant of record once those accounts exist.
export async function POST(req: Request) {
  if (process.env.NODE_ENV === "production") return bad("Not available", 404);
  const me = await apiUser();
  if (!me) return unauthorized();
  const { plan } = await req.json().catch(() => ({}));
  if (!(plan in PLANS)) return bad("Unknown plan");
  await db.update(schema.brain).set({ plan }).where(eq(schema.brain.userId, me.id));
  return Response.json({ ok: true });
}
