import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { appUrl, withProfile } from "@/lib/social";
import { apiUser, bad, loadBrain, PLANS, unauthorized } from "@/lib/server";
import { connectUrl, PLATFORMS, ZernioError } from "@/lib/zernio";

// { platform } -> { url } to send the browser to. The platform's own login page asks the user to approve.
export async function POST(req: Request) {
  const me = await apiUser();
  if (!me) return unauthorized();
  const { platform, back } = await req.json().catch(() => ({}));
  // come back to where they started: the Post page, a finished video, or the brand profile
  const page = back === "/calendar" || (typeof back === "string" && /^\/videos\/[A-Za-z0-9_-]{1,64}$/.test(back)) ? back : "/brain";
  if (!(platform in PLATFORMS)) return bad("Unknown platform");
  // each connected account costs us every month, so plans include a set number
  const { plan } = await loadBrain(me);
  const max = PLANS[plan].accounts;
  if (!max) return bad(`Posting from Presence is on the Pro and Studio plans. On ${PLANS[plan].name}, copy each post and paste it into the app.`, 402);
  const have = await db.select({ platform: schema.socialAccount.platform }).from(schema.socialAccount)
    .where(and(eq(schema.socialAccount.userId, me.id), eq(schema.socialAccount.active, true)));
  if (have.length >= max && !have.some((a) => a.platform === platform)) {
    return bad(`${PLANS[plan].name} includes ${max} connected accounts and you have ${have.length}. Disconnect one first${plan === "studio" ? "" : ", or upgrade in Settings"}.`, 402);
  }
  try {
    const url = await withProfile(me.id, me.name, (profileId) => connectUrl(platform, profileId, `${appUrl()}${page}?connected=${platform}#accounts`));
    return Response.json({ url });
  } catch (e) {
    const z = e instanceof ZernioError ? e : null;
    const reason = (z?.body as { reason?: string } | null)?.reason;
    if (reason === "twitter_passthrough") return bad("X needs a card on file at the posting service before accounts can connect (X charges per post).", 402);
    return bad(e instanceof Error ? e.message : "Could not start the connection.", z?.status === 503 ? 503 : 502);
  }
}
