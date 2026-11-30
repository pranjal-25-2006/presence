import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import DraftEditor, { type DraftRow } from "@/components/DraftEditor";
import { aiEnabled } from "@/lib/ai";
import { PLANS, loadBrain, requireUser } from "@/lib/server";

export default async function DraftPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireUser();
  const { id } = await params;
  const d = await db.query.draft.findFirst({ where: and(eq(schema.draft.id, id), eq(schema.draft.userId, me.id)) });
  if (!d) notFound();
  const { brain, plan } = await loadBrain(me);
  const siblings = d.ideaId
    ? (await db.select({ id: schema.draft.id, kind: schema.draft.kind }).from(schema.draft)
      .where(and(eq(schema.draft.userId, me.id), eq(schema.draft.ideaId, d.ideaId))))
    : [{ id: d.id, kind: d.kind }];
  const videos = await db.select({ id: schema.project.id, name: schema.project.name, status: schema.project.status }).from(schema.project)
    .where(and(eq(schema.project.userId, me.id), eq(schema.project.draftId, d.id)));
  const row = JSON.parse(JSON.stringify(d)) as DraftRow;
  return (
    <DraftEditor key={d.id} draft={row} siblings={siblings} kit={brain.kit} ai={aiEnabled()} videos={videos}
      avatar={{ consent: !!brain.consent?.avatar, provider: !!process.env.HEYGEN_API_KEY, planAllows: PLANS[plan].avatar }} />
  );
}
