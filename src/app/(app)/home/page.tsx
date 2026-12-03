import Link from "next/link";
import { redirect } from "next/navigation";
import { and, desc, eq, ne } from "drizzle-orm";
import { db, schema } from "@/db";
import { brainScore, isoWeek } from "@/lib/brain";
import { userInsights } from "@/lib/insights";
import { KIND_LABEL, fmtDate } from "@/lib/client";
import { loadBrain, requireUser } from "@/lib/server";
import { FlowSteps, Icon } from "@/components/ui";
import AskPip from "@/components/pip/AskPip";
import { FirstTour } from "@/components/pip/Spotlight";
import AutopilotCard from "@/components/AutopilotCard";

export default async function Home() {
  const me = await requireUser();
  const { brain } = await loadBrain(me);
  if (!brain.onboarded && brain.step === 0) redirect("/onboarding");
  const week = isoWeek();
  const [ins, ideas, videos, anyIdea, accounts] = await Promise.all([
    userInsights(me.id),
    db.select().from(schema.idea).where(and(eq(schema.idea.userId, me.id), eq(schema.idea.week, week), eq(schema.idea.status, "new"))),
    db.select().from(schema.project).where(and(eq(schema.project.userId, me.id), ne(schema.project.status, "waiting_upload"))).orderBy(desc(schema.project.createdAt)).limit(3),
    db.select({ id: schema.idea.id }).from(schema.idea).where(eq(schema.idea.userId, me.id)).limit(1),
    db.select({ id: schema.socialAccount.id }).from(schema.socialAccount).where(and(eq(schema.socialAccount.userId, me.id), eq(schema.socialAccount.active, true))).limit(1),
  ]);
  const thisWeek = ins.drafts.filter((d) => d.scheduledAt && isoWeek(d.scheduledAt) === week).sort((a, b) => +a.scheduledAt! - +b.scheduledAt!);
  const toApprove = ins.drafts.filter((d) => d.status === "draft").slice(0, 5);
  const postedThisWeek = ins.drafts.filter((d) => d.postedAt && isoWeek(d.postedAt) === week).length;
  const recordedThisWeek = videos.some((v) => isoWeek(v.createdAt) === week);
  const score = brainScore(brain);
  const first = me.name.split(" ")[0] || "there";
  // the first-week checklist: one obvious next step until the basics are done
  const steps = [
    { done: brain.pillars.length > 0, label: "Tell Pip about you", sub: "Your name, your work and your topics.", href: "/onboarding", cta: "Finish setup" },
    { done: anyIdea.length > 0, label: "Get your first post ideas", sub: "Pip suggests what to post this week.", href: "/ideas?first=1", cta: "Show me ideas" },
    { done: ins.drafts.length > 0, label: "Make your first post", sub: "Tap an idea and Pip writes it in your words.", href: "/ideas", cta: "Make a post" },
    { done: accounts.length > 0 || ins.drafts.some((d) => d.status === "posted"), label: "Post it", sub: "Connect LinkedIn or Instagram to post from here, or copy it and post it yourself.", href: "/calendar#accounts", cta: "Connect accounts" },
  ];
  const next = steps.find((x) => !x.done);
  const isNew = !!next && ins.drafts.filter((d) => d.status === "posted").length < 2;

  return (
    <div className="grid gap-6">
      <div>
        <h1 className="display text-[2.1rem] sm:text-5xl">Hi {first}. <span className="serif normal-case text-accent">Here&apos;s</span> your week.</h1>
      </div>

      <FirstTour />

      <FlowSteps className="" />

      {isNew && next && (
        <section className="card border-accent/60 p-5 sm:p-6" aria-label="Getting started">
          <p className="tag mb-2">Getting started · {steps.filter((x) => x.done).length} of {steps.length} done</p>
          <h2 className="text-xl font-semibold sm:text-2xl">Next: {next.label.toLowerCase()}</h2>
          <p className="mt-1 text-muted">{next.sub}</p>
          <Link href={next.href} className="btn btn-accent mt-4 w-full sm:w-auto">{next.cta}<Icon name="arrow" /></Link>
          <ol className="mt-5 grid gap-2 text-sm">
            {steps.map((x, k) => (
              <li key={x.label} className={`flex items-center gap-3 ${x.done ? "text-muted line-through" : x === next ? "text-text" : "text-muted"}`}>
                <span className={`grid h-6 w-6 flex-none place-items-center rounded-full border ${x.done ? "border-accent bg-accent text-[var(--on-accent)]" : "border-line"}`}>
                  {x.done ? <Icon name="check" className="h-3.5 w-3.5" /> : k + 1}
                </span>
                {x.label}
              </li>
            ))}
          </ol>
        </section>
      )}

      <div data-pip="main-prompt"><AskPip title="Ask Pip to make something. Just type what you want, like you'd text a friend." placeholder="e.g. write a LinkedIn post about my first client"
        suggestions={isNew ? ["give me this week's ideas", "write a post about my best lesson", "how do I connect Instagram?"] : ["give me this week's ideas", "write a carousel about my best lesson", "make a video about hiring", "post 3 times a week", "how do I connect Instagram?"]} /></div>

      {!isNew && <AutopilotCard />}

      {!isNew && <section className="card grid grid-cols-3 divide-x divide-line overflow-hidden" aria-label="This week">
        <Link href="/analytics" className="grid content-start gap-1 p-4 hover:bg-surface-2 sm:p-5">
          <span className="tag flex items-center gap-1.5"><Icon name="flame" className="h-3.5 w-3.5 text-accent" />Streak</span>
          <span className="display text-3xl sm:text-4xl">{ins.streak}</span>
          <span className="text-xs text-muted sm:text-sm">week{ins.streak === 1 ? "" : "s"} in a row{postedThisWeek ? `, ${postedThisWeek} posted` : ""}</span>
        </Link>
        <Link href="/calendar" className="grid content-start gap-1 p-4 hover:bg-surface-2 sm:p-5">
          <span className="tag">Scheduled</span>
          <span className="display text-3xl sm:text-4xl">{thisWeek.length}<span className="font-sans text-base text-muted">/{brain.cadence}</span></span>
          <span className="text-xs text-muted sm:text-sm">planned this week</span>
        </Link>
        <Link href="/ideas" className="grid content-start gap-1 p-4 hover:bg-surface-2 sm:p-5">
          <span className="tag">Ideas</span>
          <span className="display text-3xl sm:text-4xl">{ideas.length}</span>
          <span className="text-xs text-muted sm:text-sm">{ideas.length ? "waiting for you" : "get this week's"}</span>
        </Link>
      </section>}

      {!isNew && !recordedThisWeek && (
        <Link href="/studio" className="card lift flex items-center gap-4 border-accent/60 p-5">
          <span className="grid h-12 w-12 flex-none place-items-center rounded-full bg-accent text-[var(--on-accent)]"><Icon name="studio" /></span>
          <span className="flex-1">
            <span className="block font-semibold">Make this week&apos;s video (about 5 minutes)</span>
            <span className="block text-sm text-muted">Record yourself or add a clip from your phone. Pip adds captions and cuts it for every app.</span>
          </span>
          <Icon name="arrow" />
        </Link>
      )}

      {ins.drafts.length > 0 && <div className="grid gap-6 lg:grid-cols-2">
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
      </div>}

      <div className="grid gap-3 sm:grid-cols-2">
        {!isNew && score.score < 100 && (
          <Link href="/onboarding?more=1" className="card lift p-5">
            <p className="tag mb-2">Your profile is {score.score}% done</p>
            <div className="bar mb-3"><i style={{ transform: `scaleX(${score.score / 100})` }} /></div>
            <p className="text-sm text-muted">Add {score.missing.slice(0, 3).join(", ")} so posts sound more like you.</p>
          </Link>
        )}
        {ins.insights[0] && (
          <Link href="/analytics" className="card lift p-5"><p className="tag mb-2">What&apos;s working</p><p className="text-sm">{ins.insights[0].text}</p></Link>
        )}
      </div>
    </div>
  );
}
