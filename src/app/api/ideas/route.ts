import { randomUUID } from "node:crypto";
import { and, desc, eq, gte, ne } from "drizzle-orm";
import { db, schema } from "@/db";
import { aiEnabled, aiIdeas, aiMine } from "@/lib/ai";
import { aiOffMessage } from "@/lib/create";
import { ActionError, charge, generateIdeas } from "@/lib/actions";
import { IDEA_TYPES, isoWeek } from "@/lib/brain";
import { userInsights } from "@/lib/insights";
import { videoTranscript } from "@/lib/video";
import { apiUser, bad, loadBrain, refundCredits, unauthorized } from "@/lib/server";
import { templateIdeas } from "@/lib/templates";

export async function GET(req: Request) {
  const me = await apiUser();
  if (!me) return unauthorized();
  const week = new URL(req.url).searchParams.get("week") || isoWeek();
  const rows = await db.select().from(schema.idea)
    .where(and(eq(schema.idea.userId, me.id), eq(schema.idea.week, week), ne(schema.idea.status, "dismissed")))
    .orderBy(desc(schema.idea.createdAt));
  return Response.json({ ideas: rows, week, ai: aiEnabled() });
}

type In = { title: string; hook: string; angle: string; pillar: string; type: string; format: string };

async function save(userId: string, ideas: In[], source: string) {
  const week = isoWeek();
  const rows = ideas.map((x) => ({
    id: randomUUID(), userId, week, source, title: x.title.slice(0, 200), hook: x.hook.slice(0, 400), angle: x.angle.slice(0, 1000),
    pillar: x.pillar.slice(0, 120), type: x.type in IDEA_TYPES ? x.type : "lesson", format: x.format,
  }));
  if (rows.length) await db.insert(schema.idea).values(rows);
  return rows;
}

// { action: "generate" } | { action: "mine", text?, projectId? } | { action: "add", title, hook?, pillar?, type?, format? }
export async function POST(req: Request) {
  const me = await apiUser();
  if (!me) return unauthorized();
  const body = await req.json().catch(() => ({}));
  const { brain, plan } = await loadBrain(me);
  try {
    if (body.action === "generate") {
      const ins = aiEnabled() ? await userInsights(me.id) : null;
      const extra = ins?.insights.length ? `What has worked for them (from their real results): ${ins.insights.map((i) => i.text).join(" ")} Lean into this: about a third of the ideas should follow it, and say so in the angle.` : "";
      if (body.daily === true) {
        // the free plan has no automatic daily set (it would quietly use their credits)
        if (plan === "free" && aiEnabled()) return Response.json({ ideas: [], skipped: true });
        // today's ideas: a small fresh set once a day, when they open the board (no work for people who don't come back)
        const since = new Date(Date.now() - 18 * 3600_000);
        const recent = await db.select({ id: schema.idea.id }).from(schema.idea)
          .where(and(eq(schema.idea.userId, me.id), ne(schema.idea.source, "manual"), gte(schema.idea.createdAt, since))).limit(1);
        if (recent.length) return Response.json({ ideas: [], skipped: true });
        return Response.json(await generateIdeas(me, brain, "", extra, 5, true, true));
      }
      return Response.json(await generateIdeas(me, brain, String(body.focus || "").slice(0, 200), extra));
    }
    if (body.action === "mine") {
      let text = String(body.text || "");
      if (body.projectId) {
        const p = await db.query.project.findFirst({ where: and(eq(schema.project.id, String(body.projectId)), eq(schema.project.userId, me.id)) });
        if (!p) return bad("Video not found", 404);
        text = await videoTranscript(p.id);
      }
      if (text.trim().length < 200) return bad("Paste a longer transcript (a few minutes of talking) to mine.");
      if (!aiEnabled()) return bad("Pulling ideas out of long content needs AI writing, which isn't switched on for this site yet.", 503);
      const receipt = await charge(me.id, "mine", body.projectId ? "video" : "text");
      try {
        return Response.json({ ideas: await save(me.id, await aiMine(me.id, brain, text.slice(0, 120000)), "mined") });
      } catch (e) { await refundCredits(receipt); throw e; }
    }
    if (body.action === "add") {
      const title = String(body.title || "").trim();
      if (!title) return bad("Give the idea a title.");
      return Response.json({
        ideas: await save(me.id, [{
          title, hook: String(body.hook || title), angle: String(body.angle || ""), pillar: String(body.pillar || brain.pillars[0] || ""),
          type: String(body.type || "lesson"), format: String(body.format || "linkedin"),
        }], "manual"),
      });
    }
    return bad("Unknown action");
  } catch (e) {
    return bad(aiOffMessage(e), e instanceof ActionError ? e.status : 502);
  }
}
