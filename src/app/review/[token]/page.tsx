import type { Metadata } from "next";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import ReviewRoom from "@/components/ReviewRoom";
import { Logo } from "@/components/ui";
import { reviewProject } from "@/lib/review";

export const metadata: Metadata = { title: "Review a video · Presence", robots: { index: false, follow: false } };

export default async function ReviewPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const p = await reviewProject(token);
  const clips = p ? await db.select().from(schema.clip).where(eq(schema.clip.projectId, p.id)).orderBy(asc(schema.clip.idx)) : [];
  return (
    <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
      <header className="mb-6 flex items-center justify-between"><Logo href="/" /><span className="text-xs text-muted">Review link</span></header>
      {!p || !clips.length
        ? <p className="note">This review link is switched off, or the video isn&apos;t there any more. Ask the person who sent it for a new one.</p>
        : <ReviewRoom token={token} id={p.id} name={p.name} aspect={p.aspect} clips={clips.map((c) => ({ idx: c.idx, file: c.file, hook: c.hook, seconds: c.seconds }))} />}
    </main>
  );
}
