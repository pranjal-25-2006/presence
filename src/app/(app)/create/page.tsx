import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import NewDraft from "@/components/NewDraft";
import { FlowSteps, PageHead } from "@/components/ui";
import { fmtDate, KIND_LABEL } from "@/lib/client";
import { loadBrain, requireUser } from "@/lib/server";

const GROUPS = [["draft", "Waiting for your OK"], ["approved", "Approved, not scheduled"], ["scheduled", "Scheduled"], ["posted", "Posted"]] as const;

export default async function CreateIndex() {
  const me = await requireUser();
  const { brain } = await loadBrain(me);
  const drafts = await db.select().from(schema.draft).where(eq(schema.draft.userId, me.id)).orderBy(desc(schema.draft.updatedAt));
  return (
    <>
      <FlowSteps at={2} />
      <PageHead kicker="Step 2 · Scripts & posts" title={<>Your <span className="serif normal-case text-accent">scripts</span> and posts</>} hint="Write a video script or a post, or open one to edit it. Nothing goes online until you say so." />
      <div data-pip="new-draft"><NewDraft pillars={brain.pillars} /></div>
      {drafts.length === 0 ? (
        <p className="note mt-8">Nothing yet. <Link href="/ideas" className="underline">Pick an idea</Link> or start from scratch above.</p>
      ) : (
        <div className="mt-10 grid gap-8">
          {GROUPS.map(([status, label]) => {
            const rows = drafts.filter((d) => d.status === status);
            if (!rows.length) return null;
            return (
              <section key={status}>
                <h2 className="tag mb-3">{label} · {rows.length}</h2>
                <ul data-pip="drafts" className="grid gap-2 sm:grid-cols-2">
                  {rows.map((d) => (
                    <li key={d.id}>
                      <Link href={`/create/${d.id}`} className="card lift flex h-full flex-col gap-2 p-4">
                        <span className="flex items-center gap-2"><span className="chip">{KIND_LABEL[d.kind]}</span>{d.pillar && <span className="chip">{d.pillar}</span>}</span>
                        <span className="font-semibold leading-snug">{d.title || "(untitled)"}</span>
                        <span className="line-clamp-2 text-sm text-muted">{d.body}</span>
                        <span className="mt-auto text-xs text-muted">{d.scheduledAt ? `Scheduled ${fmtDate(d.scheduledAt, true)}` : d.postedAt ? `Posted ${fmtDate(d.postedAt)}` : `Edited ${fmtDate(d.updatedAt)}`}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </>
  );
}
