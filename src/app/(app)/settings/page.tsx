import { PageHead, Connect } from "@/components/ui";
import SettingsActions from "@/components/SettingsActions";
import { aiEnabled } from "@/lib/ai";
import { browserPath, rendererReady, serverless } from "@/lib/render";
import { viaWorker } from "@/lib/worker";
import { emailEnabled } from "@/lib/email";
import { enginePython } from "@/lib/jobs";
import { publisherStatus } from "@/lib/publish";
import { zernioEnabled } from "@/lib/zernio";
import { CREDIT_COST, CREDIT_LABEL, CREDIT_LIST, fmtInr, fmtUsd, PLAN_IDS, PLANS, TOPUPS } from "@/lib/plans";
import { COST_PER_CREDIT_INR, FIXED_MONTHLY_INR, fixedMonthlyTotal, INR_PER_USD, planMoney, topupMoney, ZERNIO_PER_ACCOUNT_INR } from "@/lib/economics";
import { creditBalance, isOwner, loadBrain, monthUsage, requireUser, siteMonth } from "@/lib/server";

const r0 = (n: number) => (Math.round(n) < 0 ? "−" : "") + fmtInr(Math.abs(Math.round(n)));

export default async function Settings() {
  const me = await requireUser();
  const { brain, plan } = await loadBrain(me);
  const credits = await creditBalance(me.id);
  const usage = await monthUsage(me.id);
  const owner = isOwner(me.email);
  const site = owner ? await siteMonth() : null;
  const spent = Object.entries(usage).filter(([, u]) => u.credits > 0).sort((a, b) => b[1].credits - a[1].credits);
  const resets = new Date(credits.resets).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  const pct = credits.monthly ? Math.min(1, credits.monthlyLeft / credits.monthly) : 0;

  return (
    <>
      <PageHead kicker="Settings" title={<>Plan &amp; <span className="serif normal-case text-accent">credits</span></>} hint="Every post, idea and video uses credits. Your plan gives you fresh credits every month." />

      <div className="grid gap-4 lg:grid-cols-[1.1fr_1fr] lg:gap-6">
        <section className="card p-5" data-pip="plan">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="tag mb-1">Credits left</p>
              <p className="display text-5xl tabular-nums text-accent">{credits.left.toLocaleString("en-IN")}</p>
            </div>
            <span className="chip chip-on mt-1">{PLANS[plan].name} plan</span>
          </div>
          <div className="bar mt-4"><i style={{ transform: `scaleX(${pct})` }} /></div>
          <p className="mt-2 text-sm text-muted">
            {credits.monthlyLeft.toLocaleString("en-IN")} of {credits.monthly.toLocaleString("en-IN")} monthly credits left, refills on {resets}.
            {credits.bonus > 0 && <> Plus {credits.bonus.toLocaleString("en-IN")} bonus credits that never expire.</>}
          </p>
          {spent.length > 0 && (
            <>
              <p className="tag mb-2 mt-5">Spent this month</p>
              <ul className="grid gap-1.5 text-sm">
                {spent.map(([k, u]) => (
                  <li key={k} className="flex justify-between gap-3"><span className="text-muted">{CREDIT_LABEL[k as keyof typeof CREDIT_LABEL] ?? k} × {u.n}</span><span className="tabular-nums">{u.credits}</span></li>
                ))}
              </ul>
            </>
          )}
        </section>

        <section className="card p-5">
          <p className="tag mb-3">What things cost</p>
          <ul className="grid gap-2 text-sm">
            {CREDIT_LIST.map((a) => (
              <li key={a} className="flex items-center justify-between gap-3 border-b border-line pb-2 last:border-0 last:pb-0">
                <span>{CREDIT_LABEL[a]}</span>
                <span className="chip tabular-nums">{CREDIT_COST[a]} credit{CREDIT_COST[a] === 1 ? "" : "s"}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-muted">If something fails, its credits come back. With AI off, posts made from templates cost 1 credit.</p>
        </section>
      </div>

      <section className="mt-6">
        <p className="tag mb-3">Plans</p>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {PLAN_IDS.map((id) => {
            const p = PLANS[id];
            const current = id === plan;
            return (
              <div key={id} className={`card relative grid content-start gap-3 p-5 ${current ? "!border-accent" : ""}`}>
                {p.featured && !current && <span className="absolute right-4 top-4 rounded-md bg-accent px-2 py-0.5 text-[11px] font-semibold text-[var(--on-accent)]">Most picked</span>}
                {current && <span className="absolute right-4 top-4 chip chip-on">Your plan</span>}
                <div>
                  <p className="font-semibold">{p.name}</p>
                  <p className="text-xs text-muted">{p.blurb}</p>
                </div>
                <p><span className="display text-3xl">{p.priceUsd ? fmtUsd(p.priceUsd) : "Free"}</span>{p.priceUsd > 0 && <span className="text-sm text-muted"> / month</span>}</p>
                <ul className="grid gap-1.5 text-sm text-muted">
                  {p.items.map((t) => <li key={t} className="flex gap-2"><span className="text-accent">✓</span>{t}</li>)}
                </ul>
              </div>
            );
          })}
        </div>
        <div className="note mt-3 flex flex-wrap items-center justify-between gap-2">
          <span>Need a few more? Extra credits that never expire: {TOPUPS.map((t) => `${t.credits.toLocaleString("en-IN")} for ${fmtUsd(t.priceUsd)}`).join(", ")}.</span>
          {!owner && <span className="text-text">Paid plans open soon.</span>}
        </div>
      </section>

      <section className="card mt-6 grid content-start gap-3 p-5">
        <p className="tag">Account</p>
        {owner && <Connect what="payments">To take money: a Razorpay business account (KYC with PAN and bank account), then a checkout that adds credits when a payment comes in. Until then, give credits by hand below after someone pays you by UPI.</Connect>}
        <SettingsActions plan={plan} plans={Object.fromEntries(PLAN_IDS.map((k) => [k, PLANS[k].name]))} dev={process.env.NODE_ENV !== "production"} owner={owner} email={me.email} avatarConsent={!!brain.consent?.avatar} />
      </section>

      {owner && site && <>
      <section className="card mt-6 p-5">
        <p className="tag mb-1">Money per plan (only you see this)</p>
        <p className="mb-4 text-sm text-muted">One subscriber for one month. Worst case: every credit spent on AI writing. Typical: 60% of credits used. Posting assumes {r0(ZERNIO_PER_ACCOUNT_INR.upTo100)} per connected account (Zernio, 11 to 100 accounts). Prices are in dollars, counted at ₹{INR_PER_USD} a dollar, with the fee for international cards; everything else is in rupees.</p>
        <div className="-mx-5 overflow-x-auto px-5">
          <table className="w-full min-w-[34rem] text-sm">
            <thead><tr className="text-left text-muted"><th className="py-1 font-normal">Plan</th><th className="font-normal">Price</th><th className="font-normal">AI cost (worst)</th><th className="font-normal">Posting</th><th className="font-normal">Fee</th><th className="text-right font-normal">Profit worst</th><th className="text-right font-normal">Typical</th></tr></thead>
            <tbody>
              {planMoney().map((m) => (
                <tr key={m.id} className="border-t border-line">
                  <td className="py-1.5">{PLANS[m.id].name}</td><td className="tabular-nums">{m.priceUsd ? `${fmtUsd(m.priceUsd)} (${r0(m.price)})` : "Free"}</td><td className="tabular-nums">{r0(m.aiWorst)}</td>
                  <td className="tabular-nums">{r0(m.posting)}</td><td className="tabular-nums">{r0(m.fee)}</td>
                  <td className={`text-right tabular-nums ${m.profitWorst < 0 ? "text-danger" : ""}`}>{r0(m.profitWorst)}</td>
                  <td className="text-right tabular-nums">{r0(m.profitTypical)}</td>
                </tr>
              ))}
              {topupMoney().map((t) => (
                <tr key={t.credits} className="border-t border-line text-muted">
                  <td className="py-1.5">{t.credits} extra credits</td><td className="tabular-nums">{fmtUsd(t.priceUsd)} ({r0(t.price)})</td><td className="tabular-nums">{r0(t.ai)}</td><td>–</td><td className="tabular-nums">{r0(t.fee)}</td>
                  <td className="text-right tabular-nums">{r0(t.profitWorst)}</td><td />
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-4 text-sm text-muted">
          Running the site: {FIXED_MONTHLY_INR.map((f) => `${f.what} ${f.inr ? r0(f.inr) : "free"}`).join(", ")}. About {r0(fixedMonthlyTotal())} a month in all.
        </p>
        <p className="mt-2 text-sm text-muted">
          This month so far: {site.users} {site.users === 1 ? "person" : "people"} spent {site.credits.toLocaleString("en-IN")} credits and they cost {r0(site.costUsd * INR_PER_USD)}
          {site.credits > 0 && <> (about ₹{(site.costUsd * INR_PER_USD / site.credits).toFixed(2)} a credit, against the ₹{COST_PER_CREDIT_INR.worst} the prices assume)</>}.
        </p>
      </section>

      <details className="card mt-6 p-5 text-sm">
        <summary className="cursor-pointer font-semibold">For the site owner: what&apos;s switched on</summary>
        <div className="mt-3 grid gap-2 text-muted">
          <p>AI writing: {aiEnabled() ? "on" : "off (add ANTHROPIC_API_KEY)"}</p>
          <p>Video editing: {viaWorker() ? "on (video worker connected)" : enginePython() ? "on (this server)" : "off (set VIDEO_WORKER_URL and WORKER_SECRET, see WORKER.md)"}</p>
          <p>Carousel images and PDFs: {rendererReady() ? (browserPath() ? "on (local Chrome or Edge)" : serverless() ? "on (built-in Chrome)" : "on") : "off (set BROWSER_PATH)"}</p>
          <p>Password reset emails: {emailEnabled() ? "on" : "off (add RESEND_API_KEY and EMAIL_FROM)"}</p>
          <p>Google sign-in: {process.env.GOOGLE_CLIENT_ID ? "on" : "off (add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET)"}</p>
          <p>Free Pro for listed emails: {(process.env.PRO_EMAILS ?? "").split(",").filter((e) => e.trim()).length || "none (add PRO_EMAILS)"}</p>
          <p>Posting from Presence: {zernioEnabled() ? `on · publisher ${publisherStatus().running ? "running" : "not started"}${publisherStatus().lastRun ? `, last run ${new Date(publisherStatus().lastRun!).toLocaleTimeString()}` : ""}` : "off (add ZERNIO_API_KEY)"}</p>
        </div>
      </details>
      </>}
    </>
  );
}
