import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import IdeasBoard from "@/components/IdeasBoard";
import { FlowSteps, PageHead } from "@/components/ui";
import { aiEnabled } from "@/lib/ai";
import { requireUser } from "@/lib/server";

export default async function Ideas({ searchParams }: { searchParams: Promise<{ first?: string }> }) {
  const me = await requireUser();
  const videos = await db.select({ id: schema.project.id, name: schema.project.name }).from(schema.project)
    .where(and(eq(schema.project.userId, me.id), eq(schema.project.status, "done")));
  const { first } = await searchParams;
  return (
    <>
      <FlowSteps at={1} />
      <PageHead kicker="Step 1 · Ideas" title={<>Today&apos;s <span className="serif normal-case text-accent">ideas</span></>} hint="New ideas every day. Use one, or write your own, then pick what to make: a short video, a text post, a carousel or an image post." />
      <IdeasBoard ai={aiEnabled()} first={first === "1"} videos={videos} />
    </>
  );
}
