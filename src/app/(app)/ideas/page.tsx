import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import IdeasBoard from "@/components/IdeasBoard";
import { PageHead } from "@/components/ui";
import { aiEnabled } from "@/lib/ai";
import { loadBrain, requireUser } from "@/lib/server";

export default async function Ideas({ searchParams }: { searchParams: Promise<{ first?: string }> }) {
  const me = await requireUser();
  const { brain } = await loadBrain(me);
  const videos = await db.select({ id: schema.project.id, name: schema.project.name }).from(schema.project)
    .where(and(eq(schema.project.userId, me.id), eq(schema.project.status, "done")));
  const { first } = await searchParams;
  return (
    <>
      <PageHead kicker="Ideas" title={<>This week&apos;s <span className="serif normal-case text-accent">ideas</span></>} hint="Things you could post about this week. Tap one to turn it into a post." />
      <IdeasBoard pillars={brain.pillars} ai={aiEnabled()} first={first === "1"} videos={videos} />
    </>
  );
}
