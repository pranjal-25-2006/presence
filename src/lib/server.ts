import path from "node:path";
import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { and, eq, sql } from "drizzle-orm";
import { db, dbReady, schema } from "@/db";
import { getSession } from "@/lib/auth";
import { BrainData, monthKey, normalizeBrain } from "@/lib/brain";
import { CREDIT_COST, CREDIT_LABEL, normalizePlan, PLANS, type CreditAction, type PlanId } from "@/lib/plans";

// uploaded files and renders. Vercel's disk is read-only except /tmp (which resets): see ephemeralDb.
export const STORAGE = process.env.STORAGE_DIR ? path.resolve(process.env.STORAGE_DIR) : process.env.VERCEL ? "/tmp/presence-storage" : path.join(process.cwd(), "storage");
export const userDir = (userId: string) => path.join(STORAGE, "users", userId);
export const projectDir = (id: string) => path.join(STORAGE, "projects", id);

export type Me = { id: string; email: string; name: string };

/** For server components: the signed-in user, or a redirect to /login. */
export async function requireUser(): Promise<Me> {
  await dbReady;
  const s = await getSession();
  if (!s) redirect("/login");
  return { id: s.user.id, email: s.user.email, name: s.user.name };
}

/** For route handlers: the signed-in user, or null (send 401). */
export async function apiUser(): Promise<Me | null> {
  await dbReady;
  const s = await getSession();
  return s ? { id: s.user.id, email: s.user.email, name: s.user.name } : null;
}

export const unauthorized = () => Response.json({ error: "Not signed in" }, { status: 401 });
export const bad = (error: string, status = 400) => Response.json({ error }, { status });

/** Accounts listed in PRO_EMAILS (comma-separated) get Pro without paying: for the owner and testers while payments aren't connected. */
/** The site owner: OWNER_EMAILS if set, else PRO_EMAILS (both comma-separated). Sees costs and setup status in Settings. */
export const isOwner = (email: string) => process.env.NODE_ENV !== "production"
  || (process.env.OWNER_EMAILS ?? process.env.PRO_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean).includes(email.toLowerCase());

const proByEmail = (email: string) => (process.env.PRO_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean).includes(email.toLowerCase());

export async function loadBrain(me: Me): Promise<{ brain: BrainData; plan: PlanId }> {
  const row = await db.query.brain.findFirst({ where: eq(schema.brain.userId, me.id) });
  const pro = proByEmail(me.email);
  if (!row) {
    const brain = normalizeBrain(null, me.name);
    await db.insert(schema.brain).values({ userId: me.id, data: brain, ...(pro ? { plan: "pro" } : {}) }).onConflictDoNothing();
    return { brain, plan: pro ? "pro" : "free" };
  }
  let plan = normalizePlan(row.plan);
  if (pro && (plan === "free" || plan === "starter")) {
    // saved, so background posting (which only sees the stored plan) treats this account as Pro too
    await db.update(schema.brain).set({ plan: "pro" }).where(eq(schema.brain.userId, me.id));
    plan = "pro";
  }
  return { brain: normalizeBrain(row.data, me.name), plan };
}

export async function saveBrain(me: Me, brain: BrainData) {
  await db.insert(schema.brain).values({ userId: me.id, data: brain })
    .onConflictDoUpdate({ target: schema.brain.userId, set: { data: brain, updatedAt: new Date() } });
}

// ------------------------------------------------------------- plans and credits
export { PLANS, CREDIT_COST, CREDIT_LABEL, normalizePlan, type PlanId, type CreditAction } from "@/lib/plans";

/** Estimated cost per action for work that isn't an AI call (AI calls record their real token cost separately). */
export const UNIT_COST_USD: Partial<Record<CreditAction, number>> = { video: 0.03, clips: 0.1, reedit: 0.01, quote: 0.001 };

export async function monthUsage(userId: string) {
  const rows = await db.select({ kind: schema.usage.kind, n: sql<number>`count(*)::int`, cost: sql<number>`coalesce(sum(cost_usd),0)::float`,
    tin: sql<number>`coalesce(sum(tokens_in),0)::int`, tout: sql<number>`coalesce(sum(tokens_out),0)::int`,
    credits: sql<number>`coalesce(sum(credits),0)::int` })
    .from(schema.usage).where(and(eq(schema.usage.userId, userId), eq(schema.usage.month, monthKey())))
    .groupBy(schema.usage.kind);
  const out: Record<string, { n: number; cost: number; tin: number; tout: number; credits: number }> = {};
  for (const r of rows) out[r.kind] = { n: r.n, cost: r.cost, tin: r.tin, tout: r.tout, credits: r.credits };
  return out;
}

export type Credits = { plan: PlanId; monthly: number; usedThisMonth: number; monthlyLeft: number; bonus: number; left: number; resets: string };

/** Credits left: what's left of this month's plan credits, plus bonus credits (which never expire). */
export async function creditBalance(userId: string): Promise<Credits> {
  const row = await db.query.brain.findFirst({ where: eq(schema.brain.userId, userId), columns: { plan: true, bonusCredits: true } });
  const plan = normalizePlan(row?.plan);
  const [u] = await db.select({ used: sql<number>`coalesce(sum(credits - from_bonus),0)::int` })
    .from(schema.usage).where(and(eq(schema.usage.userId, userId), eq(schema.usage.month, monthKey())));
  const monthly = PLANS[plan].credits;
  const usedThisMonth = u?.used ?? 0;
  const monthlyLeft = Math.max(0, monthly - usedThisMonth);
  const bonus = Math.max(0, row?.bonusCredits ?? 0);
  const now = new Date();
  const resets = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)).toISOString();
  return { plan, monthly, usedThisMonth, monthlyLeft, bonus, left: monthlyLeft + bonus, resets };
}

/** Thrown when there aren't enough credits. A LimitError, so every route already answers 402 with the message. */
export class CreditError extends Error {}
export { CreditError as LimitError };

/** Fails with a plain message when the user can't afford this action right now (nothing is spent). */
export async function needCredits(userId: string, action: CreditAction, times = 1) {
  const cost = CREDIT_COST[action] * times;
  const b = await creditBalance(userId);
  if (b.left < cost) {
    throw new CreditError(`${CREDIT_LABEL[action]} needs ${cost} credit${cost === 1 ? "" : "s"} and you have ${b.left} left. ${b.plan === "studio" ? "Your credits refill on the 1st of the month." : "Upgrade in Settings for more credits, or wait for the refill on the 1st."}`);
  }
  return b;
}

/** Spends credits for one action (monthly credits first, then bonus). Returns a receipt to refund if the work fails. */
export async function spendCredits(userId: string, action: CreditAction, detail = "", times = 1): Promise<string> {
  const cost = CREDIT_COST[action] * times;
  const b = await needCredits(userId, action, times);
  const fromBonus = Math.max(0, cost - b.monthlyLeft);
  if (fromBonus > 0) {
    const r = await db.update(schema.brain).set({ bonusCredits: sql`${schema.brain.bonusCredits} - ${fromBonus}` })
      .where(and(eq(schema.brain.userId, userId), sql`${schema.brain.bonusCredits} >= ${fromBonus}`)).returning({ left: schema.brain.bonusCredits });
    if (!r.length) throw new CreditError(`${CREDIT_LABEL[action]} needs ${cost} credit${cost === 1 ? "" : "s"} and you have ${b.left} left.`);
  }
  const id = randomUUID();
  await db.insert(schema.usage).values({
    id, userId, month: monthKey(), kind: action, detail, credits: cost, fromBonus,
    costUsd: (UNIT_COST_USD[action] ?? 0) * times,
  });
  return id;
}

/** Gives back the credits of a receipt (the work it paid for failed). */
export async function refundCredits(receipt: string | null | undefined) {
  if (!receipt) return;
  const row = await db.query.usage.findFirst({ where: eq(schema.usage.id, receipt) });
  if (!row) return;
  await db.delete(schema.usage).where(eq(schema.usage.id, receipt));
  if (row.fromBonus > 0) {
    await db.update(schema.brain).set({ bonusCredits: sql`${schema.brain.bonusCredits} + ${row.fromBonus}` }).where(eq(schema.brain.userId, row.userId));
  }
}

/** Adds bonus credits (owner gifts now; top-ups once payments are switched on). */
export async function addBonusCredits(userId: string, n: number) {
  await db.update(schema.brain).set({ bonusCredits: sql`greatest(0, ${schema.brain.bonusCredits} + ${Math.trunc(n)})` }).where(eq(schema.brain.userId, userId));
}

export async function recordUsage(userId: string, kind: string, detail = "", extra: Partial<{ model: string; tokensIn: number; tokensOut: number; costUsd: number }> = {}) {
  await db.insert(schema.usage).values({
    id: randomUUID(), userId, month: monthKey(), kind, detail, model: extra.model ?? null,
    tokensIn: extra.tokensIn ?? 0, tokensOut: extra.tokensOut ?? 0,
    costUsd: extra.costUsd ?? 0,
  });
}

/** All users this month: credits spent and what it really cost us (AI from token counts, the rest estimated). Owner only. */
export async function siteMonth() {
  const [r] = await db.select({ credits: sql<number>`coalesce(sum(credits),0)::int`, cost: sql<number>`coalesce(sum(cost_usd),0)::float`, users: sql<number>`count(distinct user_id)::int` })
    .from(schema.usage).where(eq(schema.usage.month, monthKey()));
  return { credits: r?.credits ?? 0, costUsd: r?.cost ?? 0, users: r?.users ?? 0 };
}
