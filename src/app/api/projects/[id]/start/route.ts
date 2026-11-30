import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { startJob } from "@/lib/jobs";
import { apiUser, bad, recordUsage, unauthorized } from "@/lib/server";

// Starts the edit once the upload is complete.
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await apiUser();
  if (!me) return unauthorized();
  const { id } = await params;
  const p = await db.query.project.findFirst({ where: and(eq(schema.project.id, id), eq(schema.project.userId, me.id)) });
  if (!p) return bad("Video not found", 404);
  if (p.status !== "waiting_upload" && p.status !== "failed") return bad("This video has already started.", 409);
  if (!p.sourceFiles?.length) return bad("Upload or record a video first.");
  await db.update(schema.project).set({ status: "queued", updatedAt: new Date() }).where(eq(schema.project.id, id));
  if (p.status === "waiting_upload") await recordUsage(me.id, "video", p.editType);
  await startJob(id);
  return Response.json({ ok: true });
}
