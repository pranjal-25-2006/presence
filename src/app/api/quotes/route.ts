import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { aiEnabled, aiQuotes } from "@/lib/ai";
import { videoTranscript } from "@/lib/video";
import { apiUser, bad, loadBrain, unauthorized } from "@/lib/server";
import { pickQuotes } from "@/lib/templates";

// { text } or { draftId } or { projectId } -> the best quotable lines, word for word
export async function POST(req: Request) {
  const me = await apiUser();
  if (!me) return unauthorized();
  const b = await req.json().catch(() => ({}));
  let text = String(b.text || "");
  if (b.draftId) {
    const d = await db.query.draft.findFirst({ where: and(eq(schema.draft.id, String(b.draftId)), eq(schema.draft.userId, me.id)) });
    text = d?.body ?? "";
  }
  if (b.projectId) {
    const p = await db.query.project.findFirst({ where: and(eq(schema.project.id, String(b.projectId)), eq(schema.project.userId, me.id)) });
    text = p ? await videoTranscript(p.id) : "";
  }
  if (text.trim().length < 30) return bad("Not enough text to pull a quote from.");
  const local = pickQuotes(text);
  if (!aiEnabled()) return Response.json({ lines: local, by: "rules" });
  try {
    const { brain } = await loadBrain(me);
    const r = await aiQuotes(me.id, brain, text);
    return Response.json({ lines: r.lines.length ? r.lines : local, by: "ai" });
  } catch {
    return Response.json({ lines: local, by: "rules" });
  }
}
