import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { startJob } from "@/lib/jobs";
import { apiUser, bad, LimitError, spendCredits, unauthorized } from "@/lib/server";

// Starts the edit once the upload is complete.
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await apiUser();
  if (!me) return unauthorized();
  const { id } = await params;
  const p = await db.query.project.findFirst({ where: and(eq(schema.project.id, id), eq(schema.project.userId, me.id)) });
  if (!p) return bad("Video not found", 404);
  if (p.status !== "waiting_upload" && p.status !== "failed") return bad("This video has already started.", 409);
  if (!p.sourceFiles?.length) return bad("Upload or record a video first.");
  // credits are spent once, on the first start; a retry after a failed render is free
  if (p.status === "waiting_upload") {
    try {
      await spendCredits(me.id, p.editType === "clips" ? "clips" : "video", p.editType);
    } catch (e) {
      if (e instanceof LimitError) return bad(e.message, 402);
      throw e;
    }
  }
  await db.update(schema.project).set({ status: "queued", updatedAt: new Date() }).where(eq(schema.project.id, id));
  await startJob(id);
  return Response.json({ ok: true });
}
