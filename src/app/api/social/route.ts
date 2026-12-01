import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { canAutoPost, publisherStatus } from "@/lib/publish";
import { apiUser, loadBrain, saveBrain, unauthorized } from "@/lib/server";
import { PLATFORMS, zernioEnabled } from "@/lib/zernio";

// Connected accounts and whether posting is available.
export async function GET() {
  const me = await apiUser();
  if (!me) return unauthorized();
  const { plan, brain } = await loadBrain(me);
  const accounts = await db.select().from(schema.socialAccount).where(eq(schema.socialAccount.userId, me.id));
  return Response.json({
    enabled: zernioEnabled(), canAutoPost: canAutoPost(plan), accounts,
    platforms: Object.entries(PLATFORMS).map(([id, p]) => ({ id, label: p.label })), publisher: publisherStatus(),
    reels: brain.reels ?? null,
  });
}

// PATCH { reels: { targets, remember } }: where finished reels go, and whether to skip asking which socials next time.
export async function PATCH(req: Request) {
  const me = await apiUser();
  if (!me) return unauthorized();
  const b = await req.json().catch(() => ({}));
  const r = b?.reels;
  if (!r || !Array.isArray(r.targets)) return Response.json({ error: "Nothing to save." }, { status: 400 });
  const { brain } = await loadBrain(me);
  const mine = new Set((await db.select({ id: schema.socialAccount.id }).from(schema.socialAccount).where(eq(schema.socialAccount.userId, me.id))).map((a) => a.id));
  brain.reels = { targets: (r.targets as unknown[]).map(String).filter((t) => mine.has(t)).slice(0, 10), remember: r.remember === true };
  await saveBrain(me, brain);
  return Response.json({ reels: brain.reels });
}
