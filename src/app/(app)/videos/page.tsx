import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import MomentSearch from "@/components/MomentSearch";
import { Icon, PageHead } from "@/components/ui";
import { fmtDate } from "@/lib/client";
import { requireUser } from "@/lib/server";

const STATUS: Record<string, string> = { waiting_upload: "Not uploaded", queued: "Queued", running: "Editing…", done: "Ready", failed: "Failed" };

export default async function Videos() {
  const me = await requireUser();
  const rows = await db.select().from(schema.project).where(eq(schema.project.userId, me.id)).orderBy(desc(schema.project.createdAt));
  return (
    <>
      <PageHead kicker="My videos" title={<>Your <span className="serif normal-case text-accent">videos</span></>} hint="Every video Pip has edited for you. Open one to watch, download or post it.">
        <Link href="/studio" className="btn btn-accent"><Icon name="studio" />Make a video</Link>
      </PageHead>
      {rows.some((p) => p.status === "done") && <MomentSearch />}
      {rows.length === 0 ? <p className="note">No videos yet. Tap “Make a video” to record one or upload one from your phone.</p> : (
        <ul data-pip="videos" className="grid gap-2 sm:grid-cols-2">
          {rows.map((p) => (
            <li key={p.id}>
              <Link href={`/videos/${p.id}`} className="card lift flex items-center gap-4 p-4">
                <span className="grid h-12 w-12 flex-none place-items-center rounded-xl bg-surface-2"><Icon name="video" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{p.name}</span>
                  <span className="block text-xs text-muted">{p.editType === "clips" ? "Long video → clips" : "Talking head"} · {[p.aspect, ...Object.keys(p.formats)].join(" · ")} · {fmtDate(p.createdAt)}</span>
                </span>
                <span className={`chip ${p.status === "done" ? "chip-on" : ""}`}>{STATUS[p.status] ?? p.status}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
