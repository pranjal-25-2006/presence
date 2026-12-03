import Link from "next/link";
import { FORMATS, IDEA_TYPES, monthKey } from "@/lib/brain";
import { userInsights } from "@/lib/insights";
import { weeklyReport } from "@/lib/report";
import { monthUsage, requireUser } from "@/lib/server";
import { Connect, PageHead } from "@/components/ui";
import SendReport from "@/components/SendReport";
import { zernioEnabled } from "@/lib/zernio";

function Bars({ rows, label }: { rows: [string, number][]; label: (k: string) => string }) {
  const max = Math.max(1, ...rows.map((r) => r[1]));
  if (!rows.length) return <p className="text-sm text-muted">Nothing yet.</p>;
  return (
    <ul className="grid gap-2">
      {rows.map(([k, n]) => (
        <li key={k} className="grid grid-cols-[8rem_1fr_2rem] items-center gap-3 text-sm">
          <span className="truncate text-muted" title={label(k)}>{label(k)}</span>
          <span className="h-2 rounded bg-surface-2"><span className="block h-2 rounded bg-accent" style={{ width: `${(n / max) * 100}%` }} /></span>
          <span className="text-right tabular-nums">{n}</span>
        </li>
      ))}
    </ul>
  );
}

const count = (xs: string[]) => [...xs.reduce((m, k) => m.set(k, (m.get(k) ?? 0) + 1), new Map<string, number>()).entries()].sort((a, b) => b[1] - a[1]);

export default async function Analytics() {
  const me = await requireUser();
  const [ins, usage, report] = await Promise.all([userInsights(me.id), monthUsage(me.id), weeklyReport(me.id, me.name)]);
  const posted = ins.posted;
  const ai = usage.ai;
  return (
    <>
      <PageHead kicker="Results" title={<>What&apos;s <span className="serif normal-case text-accent">working</span></>} hint="How your posts did, so next week's ideas lean into what works." />
      <div className="grid gap-3 sm:grid-cols-4" data-pip="analytics">
        {[["Streak", `${ins.streak} wk`], ["Posted", posted.length], ["With results", ins.measured], ["You edit", ins.editRate === null ? "—" : `${Math.round(ins.editRate * 100)}%`]].map(([k, v]) => (
          <div key={k} className="card p-5"><p className="tag mb-2">{k}</p><p className="display text-4xl">{v}</p></div>
        ))}
      </div>
      <p className="mt-2 text-xs text-muted">“You edit” is how much of each draft you change before approving it. It should fall as the Brain learns your voice.</p>

      <section className="card mt-6 p-5">
        <h2 className="mb-3 font-semibold">Learning loop</h2>
        {ins.insights.length ? (
          <ul className="grid gap-2">{ins.insights.map((i) => <li key={i.text} className="text-sm">— {i.text}</li>)}</ul>
        ) : (
          <p className="text-sm text-muted">We need results from at least a few posted pieces before we say anything about what works. After you post, open the draft and enter its likes and comments (the APIs fill this in automatically once connected). {ins.measured ? `${ins.measured} so far.` : ""}</p>
        )}
        {ins.insights.length > 0 && <p className="mt-3 text-xs text-muted">Next week&apos;s ideas lean into this automatically. <Link href="/ideas" className="underline">Ideas</Link></p>}
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <section className="card p-5"><h2 className="mb-4 font-semibold">Posted by pillar</h2><Bars rows={count(posted.map((d) => d.pillar || "No pillar"))} label={(k) => k} /></section>
        <section className="card p-5"><h2 className="mb-4 font-semibold">By format</h2><Bars rows={count(posted.map((d) => d.kind))} label={(k) => FORMATS[k] ?? k} /></section>
        <section className="card p-5"><h2 className="mb-4 font-semibold">By idea type</h2><Bars rows={count(posted.map((d) => d.ideaType || "other"))} label={(k) => IDEA_TYPES[k] ?? k} /></section>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className="card p-5">
          <h2 className="mb-3 font-semibold">Platform analytics</h2>
          {zernioEnabled() ? (
            <p className="text-sm text-muted">Posts published from Presence pull impressions, likes, comments and shares automatically every 6 hours for 30 days. {ins.drafts.filter((d) => d.data.metrics?.source === "zernio").length} posts synced so far. Posts you made by hand still take numbers you type in.</p>
          ) : <Connect what="your social accounts">Once your accounts are connected on the Post page, results come in by themselves. Until then, type in the numbers by hand and Pip still learns from them.</Connect>}
        </section>
        <section className="card p-5">
          <h2 className="mb-3 font-semibold">Weekly report email</h2>
          <pre className="whitespace-pre-wrap rounded-xl bg-surface-2 p-4 font-sans text-sm text-muted">{`Subject: ${report.subject}\n\n${report.text}`}</pre>
          <SendReport canSend={!!(process.env.RESEND_API_KEY && process.env.EMAIL_FROM)} />
        </section>
      </div>

      <p className="mt-6 text-xs text-muted">AI this month ({monthKey()}): {ai ? `${ai.n} calls, ${(ai.tin / 1000).toFixed(1)}k tokens in, ${(ai.tout / 1000).toFixed(1)}k out, $${ai.cost.toFixed(3)}` : "none"}.</p>
    </>
  );
}
