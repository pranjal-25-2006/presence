import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { ALL_KINDS, aiOffMessage, createDraft, IdeaLike } from "@/lib/create";
import { apiUser, bad, LimitError, loadBrain, unauthorized } from "@/lib/server";

export async function GET(req: Request) {
  const me = await apiUser();
  if (!me) return unauthorized();
  const status = new URL(req.url).searchParams.get("status");
  const where = status ? and(eq(schema.draft.userId, me.id), eq(schema.draft.status, status)) : eq(schema.draft.userId, me.id);
  const rows = await db.select().from(schema.draft).where(where).orderBy(desc(schema.draft.updatedAt)).limit(200);
  return Response.json({ drafts: rows });
}

const s = (v: unknown, n: number) => String(v ?? "").slice(0, n);

// { kind, ideaId } or { kind, idea: { title, hook, angle, type, pillar } } or { kind: "quote", quote: { text } }
export async function POST(req: Request) {
  const me = await apiUser();
  if (!me) return unauthorized();
  const body = await req.json().catch(() => ({}));
  const kind = String(body.kind || "");
  if (!ALL_KINDS.includes(kind)) return bad(`kind must be one of ${ALL_KINDS.join(", ")}`);
  const { brain, plan } = await loadBrain(me);
  let idea: IdeaLike | null = null;
  if (body.ideaId) {
    const row = await db.query.idea.findFirst({ where: and(eq(schema.idea.id, String(body.ideaId)), eq(schema.idea.userId, me.id)) });
    if (!row) return bad("Idea not found", 404);
    idea = row;
  } else if (body.idea?.title || body.quote?.text) {
    const i = body.idea ?? {};
    idea = {
      title: s(i.title || body.quote?.text, 200), hook: s(i.hook || i.title || body.quote?.text, 400), angle: s(i.angle, 1000),
      type: s(i.type || "lesson", 20), pillar: s(i.pillar, 120),
    };
  }
  if (!idea) return bad("Pick an idea or write one.");
  try {
    const extra = kind === "quote"
      ? { quote: { text: s(body.quote?.text || idea.hook, 300), layout: body.quote?.layout === "bigidea" ? "bigidea" as const : undefined }, projectId: body.projectId }
      : { projectId: body.projectId };
    const id = await createDraft(me, brain, plan, kind, idea, extra);
    return Response.json({ id });
  } catch (e) {
    return bad(aiOffMessage(e), e instanceof LimitError ? 402 : 502);
  }
}
