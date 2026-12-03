import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { addBonusCredits, apiUser, bad, creditBalance, isOwner, unauthorized } from "@/lib/server";

// GET: your credits. POST { email, credits } (site owner only): give someone bonus credits, e.g. after a payment by UPI.
export async function GET() {
  const me = await apiUser();
  if (!me) return unauthorized();
  return Response.json(await creditBalance(me.id));
}

export async function POST(req: Request) {
  const me = await apiUser();
  if (!me) return unauthorized();
  if (!isOwner(me.email)) return bad("Not available", 404);
  const b = await req.json().catch(() => ({}));
  const n = Math.trunc(Number(b.credits));
  if (!Number.isFinite(n) || n === 0 || Math.abs(n) > 100000) return bad("Give a number of credits, like 500.");
  const email = String(b.email || me.email).trim().toLowerCase();
  const u = await db.query.user.findFirst({ where: eq(schema.user.email, email) });
  if (!u) return bad("No account with that email.", 404);
  const has = await db.query.brain.findFirst({ where: eq(schema.brain.userId, u.id), columns: { userId: true } });
  if (!has) return bad("That person hasn't finished signing up yet.", 409);
  await addBonusCredits(u.id, n);
  return Response.json({ ok: true, ...(await creditBalance(u.id)) });
}
