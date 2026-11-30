import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { canAutoPost, publisherStatus } from "@/lib/publish";
import { apiUser, loadBrain, unauthorized } from "@/lib/server";
import { PLATFORMS, zernioEnabled } from "@/lib/zernio";

// Connected accounts and whether posting is available.
export async function GET() {
  const me = await apiUser();
  if (!me) return unauthorized();
  const { plan } = await loadBrain(me);
  const accounts = await db.select().from(schema.socialAccount).where(eq(schema.socialAccount.userId, me.id));
  return Response.json({
    enabled: zernioEnabled(), canAutoPost: canAutoPost(plan), accounts,
    platforms: Object.entries(PLATFORMS).map(([id, p]) => ({ id, label: p.label })), publisher: publisherStatus(),
  });
}
