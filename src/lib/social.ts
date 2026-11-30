import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { ensureProfile, listAccounts, ZernioError } from "@/lib/zernio";

/** The user's profile at the posting service, created on first use. */
export async function profileFor(userId: string, name: string, fresh = false) {
  const row = await db.query.brain.findFirst({ where: eq(schema.brain.userId, userId) });
  if (row?.publisherProfileId && !fresh) return row.publisherProfileId;
  const id = await ensureProfile(userId, name);
  await db.update(schema.brain).set({ publisherProfileId: id }).where(eq(schema.brain.userId, userId));
  return id;
}

/** Runs fn with the user's profile id; if the service no longer knows that profile, makes a new one and retries once. */
export async function withProfile<T>(userId: string, name: string, fn: (profileId: string) => Promise<T>): Promise<T> {
  try {
    return await fn(await profileFor(userId, name));
  } catch (e) {
    if (!(e instanceof ZernioError) || (e.status !== 404 && e.status !== 400)) throw e;
    return fn(await profileFor(userId, name, true));
  }
}

/** Mirrors the accounts connected at the posting service into our table. */
export async function syncAccounts(userId: string, profileId: string) {
  const remote = await listAccounts(profileId);
  const ids = new Set(remote.map((a) => a._id));
  const local = await db.select().from(schema.socialAccount).where(eq(schema.socialAccount.userId, userId));
  for (const a of remote) {
    const values = { platform: a.platform, username: a.username || a.displayName || "", active: a.isActive !== false };
    await db.insert(schema.socialAccount).values({ id: a._id, userId, ...values })
      .onConflictDoUpdate({ target: schema.socialAccount.id, set: values });
  }
  for (const l of local) if (!ids.has(l.id)) await db.update(schema.socialAccount).set({ active: false }).where(eq(schema.socialAccount.id, l.id));
  return db.select().from(schema.socialAccount).where(eq(schema.socialAccount.userId, userId));
}

export const appUrl = () => (process.env.APP_URL || process.env.BETTER_AUTH_URL || "http://localhost:3100").replace(/\/$/, "");
