import path from "node:path";
import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { and, eq, sql } from "drizzle-orm";
import { db, dbReady, schema } from "@/db";
import { getSession } from "@/lib/auth";
import { BrainData, monthKey, normalizeBrain } from "@/lib/brain";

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
  let plan = (row.plan as PlanId) || "free";
  if (pro && plan === "free") {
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

// ------------------------------------------------------------- plans and limits
export type PlanId = "free" | "pro" | "pro_avatar" | "team";
export const PLANS: Record<PlanId, { name: string; price: string; limits: Record<"post" | "carousel" | "video" | "quote", number>; avatar: boolean }> = {
  free: { name: "Free", price: "$0", limits: { post: 5, carousel: 1, video: 1, quote: 5 }, avatar: false },
  pro: { name: "Pro", price: "$29/month (₹1,499 in India)", limits: { post: Infinity, carousel: Infinity, video: 12, quote: Infinity }, avatar: false },
  pro_avatar: { name: "Pro + Avatar", price: "$59/month", limits: { post: Infinity, carousel: Infinity, video: 12, quote: Infinity }, avatar: true },
  team: { name: "Team", price: "$99/month", limits: { post: Infinity, carousel: Infinity, video: 36, quote: Infinity }, avatar: false },
};

/** Internal cost per action, so prices stay above cost. Video ≈ local compute; AI from real token counts. */
export const UNIT_COST_USD = { video: 0.04, carousel: 0.002, quote: 0.001, post: 0 };

export async function monthUsage(userId: string) {
  const rows = await db.select({ kind: schema.usage.kind, n: sql<number>`count(*)::int`, cost: sql<number>`coalesce(sum(cost_usd),0)::float`,
    tin: sql<number>`coalesce(sum(tokens_in),0)::int`, tout: sql<number>`coalesce(sum(tokens_out),0)::int` })
    .from(schema.usage).where(and(eq(schema.usage.userId, userId), eq(schema.usage.month, monthKey())))
    .groupBy(schema.usage.kind);
  const out: Record<string, { n: number; cost: number; tin: number; tout: number }> = {};
  for (const r of rows) out[r.kind] = { n: r.n, cost: r.cost, tin: r.tin, tout: r.tout };
  return out;
}

/** Throws a user-facing message when the plan's monthly limit for this kind is used up. */
export async function checkLimit(userId: string, plan: PlanId, kind: "post" | "carousel" | "video" | "quote") {
  const limit = PLANS[plan].limits[kind];
  if (limit === Infinity) return;
  const u = await monthUsage(userId);
  if ((u[kind]?.n ?? 0) >= limit) {
    throw new LimitError(`You've used all ${limit} ${kind === "post" ? "text posts" : kind + "s"} on the ${PLANS[plan].name} plan this month. Upgrade in Settings to keep going.`);
  }
}
export class LimitError extends Error {}

export async function recordUsage(userId: string, kind: string, detail = "", extra: Partial<{ model: string; tokensIn: number; tokensOut: number; costUsd: number }> = {}) {
  await db.insert(schema.usage).values({
    id: randomUUID(), userId, month: monthKey(), kind, detail, model: extra.model ?? null,
    tokensIn: extra.tokensIn ?? 0, tokensOut: extra.tokensOut ?? 0,
    costUsd: extra.costUsd ?? (UNIT_COST_USD as Record<string, number>)[kind] ?? 0,
  });
}
