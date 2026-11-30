import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { PublishError, publishDraft, refreshPublish, syncAnalytics } from "@/lib/publish";
import { apiUser, bad, unauthorized } from "@/lib/server";

// POST { action: "now" | "refresh" | "analytics" }
export const maxDuration = 300;

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await apiUser();
  if (!me) return unauthorized();
  const d = await db.query.draft.findFirst({ where: and(eq(schema.draft.id, (await params).id), eq(schema.draft.userId, me.id)) });
  if (!d) return bad("Not found", 404);
  const { action = "now" } = await req.json().catch(() => ({}));
  try {
    if (action === "refresh") return Response.json({ publish: await refreshPublish(d) });
    if (action === "analytics") return Response.json({ metrics: await syncAnalytics(d) });
    const publish = await publishDraft(d.id);
    if (publish.status === "failed") return Response.json({ publish, error: publish.error }, { status: 502 });
    return Response.json({ publish });
  } catch (e) {
    return bad(e instanceof Error ? e.message : "Publishing failed.", e instanceof PublishError ? 400 : 502);
  }
}
