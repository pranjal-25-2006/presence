import Link from "next/link";
import { redirect } from "next/navigation";
import { and, desc, eq, ne } from "drizzle-orm";
import { db, schema } from "@/db";
import { brainScore, isoWeek } from "@/lib/brain";
import { userInsights } from "@/lib/insights";
import { aiEnabled } from "@/lib/ai";
import { KIND_LABEL, fmtDate } from "@/lib/client";
import { loadBrain, requireUser } from "@/lib/server";
import { Icon } from "@/components/ui";
import AskPip from "@/components/pip/AskPip";
import { FirstTour } from "@/components/pip/Spotlight";
import AutopilotCard from "@/components/AutopilotCard";

export default async function Home() {
  const me = await requireUser();
  const { brain } = await loadBrain(me);
  if (!brain.onboarded && brain.step === 0) redirect("/onboarding");
  const week = isoWeek();
  const [ins, ideas, videos] = await Promise.all([
    userInsights(me.id),
    db.select().from(schema.idea).where(and(eq(schema.idea.userId, me.id), eq(schema.idea.week, week), eq(schema.idea.status, "new"))),
    db.select().from(schema.project).where(and(eq(schema.project.userId, me.id), ne(schema.project.status, "waiting_upload"))).orderBy(desc(schema.project.createdAt)).limit(3),
  ]);
  const thisWeek = ins.drafts.filter((d) => d.scheduledAt && isoWeek(d.scheduledAt) === week).sort((a, b) => +a.scheduledAt! - +b.scheduledAt!);
  const toApprove = ins.drafts.filter((d) => d.status === "draft").slice(0, 5);
  const postedThisWeek = ins.drafts.filter((d) => d.postedAt && isoWeek(d.postedAt) === week).length;
  const recordedThisWeek = videos.some((v) => isoWeek(v.createdAt) === week);
  const score = brainScore(brain);
  const first = me.name.split(" ")[0] || "there";

  return (
    <div className="grid gap-6">
      <div>
        <p className="tag mb-3">This week · {week}</p>
        <h1 className="display text-4xl sm:text-6xl">Hi {first}. <span className="serif normal-case text-accent">Here&apos;s</span> your week.</h1>
      </div>

      <FirstTour />
      <div data-pip="main-prompt"><AskPip title="What should we make this week? Ask anything, or drop in a video, document or photo." placeholder="e.g. write a LinkedIn post about losing our biggest client, or record a reel about hiring"
        suggestions={["give me this week's ideas", "write a carousel about my best lesson", "make a video about hiring", "post 3 times a week", "how do I connect Instagram?"]} /></div>

      <AutopilotCard />

      <section className="grid gap-3 sm:grid-cols-3">
        <div className="card p-5">
          <p className="tag mb-3 flex items-center gap-2"><Icon name="flame" className="h-4 w-4 text-accent" />Streak</p>
          <p className="display text-5xl">{ins.streak}<span className="ml-2 font-sans text-base normal-case text-muted">week{ins.streak === 1 ? "" : "s"} in a row</span></p>
          <p className="mt-2 text-sm text-muted">{postedThisWeek ? `${postedThisWeek} posted this week.` : "Post one thing this week to keep it going."}</p>
        </div>
        <div className="card p-5">
          <p className="tag mb-3">Scheduled</p>
          <p className="display text-5xl">{thisWeek.length}<span className="ml-2 font-sans text-base normal-case text-muted">of {brain.cadence} planned</span></p>
          <p className="mt-2 text-sm text-muted"><Link href="/calendar" className="underline underline-offset-4">Open the calendar</Link></p>
        </div>
        <div className="card p-5">
          <p className="tag mb-3">Ideas waiting</p>
          <p className="display text-5xl">{ideas.length}</p>
          <p className="mt-2 text-sm text-muted"><Link href="/ideas" className="underline underline-offset-4">{ideas.length ? "Pick a few" : "Get this week's ideas"}</Link></p>
        </div>
      </section>

      {!recordedThisWeek && (
        <Link href="/studio" className="card lift flex items-center gap-4 border-accent/60 p-5">
          <span className="grid h-12 w-12 flex-none place-items-center rounded-full bg-accent text-[#0b0b0d]"><Icon name="studio" /></span>
          <span className="flex-1">
            <span className="block font-semibold">Record your weekly video (about 5 minutes)</span>
            <span className="block text-sm text-muted">Read a script off the teleprompter. We edit it and export every format.</span>
          </span>
          <Icon name="arrow" />
        </Link>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card min-w-0 p-5">
          <div className="mb-4 flex items-center justify-between"><h2 className="font-semibold">Coming up</h2><Link href="/calendar" className="text-sm text-muted hover:text-text">Calendar</Link></div>
          {thisWeek.length ? (
            <ul className="grid grid-cols-[minmax(0,1fr)] gap-2">
              {thisWeek.map((d) => (
                <li key={d.id}><Link href={`/create/${d.id}`} className="flex items-center gap-3 rounded-xl border border-line px-3 py-2.5 hover:border-muted">
                  <span className="w-24 flex-none text-xs text-muted">{fmtDate(d.scheduledAt, true)}</span>
                  <span className="min-w-0 flex-1 truncate text-sm">{d.title || d.body.slice(0, 60)}</span>
                  <span className={`chip ${d.status === "posted" ? "chip-on" : ""}`}>{d.status === "posted" ? "Posted" : KIND_LABEL[d.kind]}</span>
                </Link></li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted">Nothing scheduled yet. Approve a draft and drop it on the calendar.</p>}
        </section>

        <section className="card min-w-0 p-5">
          <div className="mb-4 flex items-center justify-between"><h2 className="font-semibold">Waiting for your OK</h2><Link href="/create" className="text-sm text-muted hover:text-text">All drafts</Link></div>
          {toApprove.length ? (
            <ul className="grid grid-cols-[minmax(0,1fr)] gap-2">
              {toApprove.map((d) => (
                <li key={d.id}><Link href={`/create/${d.id}`} className="flex items-center gap-3 rounded-xl border border-line px-3 py-2.5 hover:border-muted">
                  <span className="min-w-0 flex-1 truncate text-sm">{d.title || d.body.slice(0, 60)}</span>
                  <span className="chip">{KIND_LABEL[d.kind]}</span>
                </Link></li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted">No drafts waiting. <Link href="/ideas" className="underline underline-offset-4">Turn an idea into a post</Link>.</p>}
        </section>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {score.score < 100 && (
          <Link href="/brain" className="card lift p-5">
            <p className="tag mb-2">Brand Brain {score.score}%</p>
            <div className="bar mb-3"><i style={{ transform: `scaleX(${score.score / 100})` }} /></div>
            <p className="text-sm text-muted">Add {score.missing.slice(0, 3).join(", ")} so drafts sound more like you.</p>
          </Link>
        )}
        {!aiEnabled() && (
          <div className="note">
            <p className="text-text">AI writing is off.</p>
            <p className="mt-1">Ideas and drafts come from templates built on your own words. Add <code className="text-text">ANTHROPIC_API_KEY</code> to <code>.env.local</code> to write in your voice.</p>
          </div>
        )}
        {ins.insights[0] && (
          <Link href="/analytics" className="card lift p-5"><p className="tag mb-2">What&apos;s working</p><p className="text-sm">{ins.insights[0].text}</p></Link>
        )}
      </div>
    </div>
  );
}
