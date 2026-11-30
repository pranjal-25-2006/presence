import { createHmac, timingSafeEqual } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { db, dbReady, schema } from "@/db";
import { refreshPublish } from "@/lib/publish";
import { syncAccounts } from "@/lib/social";

// Zernio webhook: post.* events update the draft's publish status; account.* events refresh connected accounts.
// Register it with POST /v1/webhooks/settings, url = <APP_URL>/api/webhooks/zernio, secret = ZERNIO_WEBHOOK_SECRET.
export async function POST(req: Request) {
  await dbReady;
  const secret = process.env.ZERNIO_WEBHOOK_SECRET;
  if (!secret) return new Response("Webhook secret not configured", { status: 503 });
  const raw = Buffer.from(await req.arrayBuffer());
  const sig = req.headers.get("x-zernio-signature") || req.headers.get("x-late-signature") || "";
  const want = createHmac("sha256", secret).update(raw).digest("hex");
  if (sig.length !== want.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return new Response("Bad signature", { status: 401 });

  const evt = JSON.parse(raw.toString("utf8")) as { id: string; event: string; post?: { _id?: string; id?: string }; profiles?: { _id?: string; externalId?: string }[] };
  const fresh = await db.insert(schema.webhookEvent).values({ id: evt.id }).onConflictDoNothing().returning();
  if (!fresh.length || (evt as { test?: boolean }).test) return Response.json({ ok: true, duplicate: !fresh.length });

  // answer within 5 seconds; do the work afterwards
  queueMicrotask(async () => {
    try {
      if (evt.event.startsWith("post.")) {
        const postId = evt.post?._id ?? evt.post?.id;
        if (postId) {
          const rows = await db.select().from(schema.draft).where(sql`${schema.draft.data}->'publish'->>'postId' = ${postId}`);
          for (const d of rows) {
            if (d.data.publish?.status !== "publishing") {
              d.data.publish = { ...d.data.publish!, status: "publishing" }; // re-read the final state
            }
            await refreshPublish(d);
          }
        }
      }
      if (evt.event.startsWith("account.")) {
        for (const p of evt.profiles ?? []) {
          if (!p.externalId || !p._id) continue;
          const row = await db.query.brain.findFirst({ where: eq(schema.brain.userId, p.externalId) });
          if (row) await syncAccounts(p.externalId, p._id);
        }
      }
    } catch (e) {
      console.error("zernio webhook", evt.event, e);
    }
  });
  return Response.json({ ok: true });
}
