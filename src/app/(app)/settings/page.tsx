import { PageHead, Connect } from "@/components/ui";
import SettingsActions from "@/components/SettingsActions";
import { aiEnabled } from "@/lib/ai";
import { browserPath } from "@/lib/render";
import { enginePython } from "@/lib/jobs";
import { publisherStatus } from "@/lib/publish";
import { zernioEnabled } from "@/lib/zernio";
import { PLANS, UNIT_COST_USD, loadBrain, monthUsage, requireUser, type PlanId } from "@/lib/server";

export default async function Settings() {
  const me = await requireUser();
  const { brain, plan } = await loadBrain(me);
  const usage = await monthUsage(me.id);
  const limits = PLANS[plan].limits;
  const rows: [string, "post" | "carousel" | "video" | "quote"][] = [["Text posts", "post"], ["Carousels", "carousel"], ["Videos", "video"], ["Quote cards", "quote"]];
  const totalCost = Object.values(usage).reduce((s, u) => s + u.cost, 0);
  return (
    <>
      <PageHead kicker="Settings" title={<>Plan &amp; <span className="serif normal-case text-accent">account</span></>} />
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card p-5" data-pip="plan">
          <p className="tag mb-2">Your plan</p>
          <p className="display text-4xl">{PLANS[plan].name}</p>
          <p className="mb-5 text-sm text-muted">{PLANS[plan].price}</p>
          <p className="tag mb-3">This month</p>
          <ul className="grid gap-3">
            {rows.map(([label, k]) => {
              const used = usage[k]?.n ?? 0;
              const lim = limits[k];
              return (
                <li key={k} className="grid gap-1.5 text-sm">
                  <span className="flex justify-between"><span>{label}</span><span className="tabular-nums text-muted">{used} / {lim === Infinity ? "unlimited" : lim}</span></span>
                  {lim !== Infinity && <div className="bar"><i style={{ transform: `scaleX(${Math.min(1, used / lim)})` }} /></div>}
                </li>
              );
            })}
          </ul>
        </section>
        <section className="card grid content-start gap-3 p-5">
          <p className="tag">Upgrade</p>
          <Connect what="payments">Razorpay (India, UPI) and a merchant of record (Paddle or similar) for international cards. Both need business accounts, which haven&apos;t been created yet.</Connect>
          <SettingsActions plan={plan} plans={Object.fromEntries(Object.entries(PLANS).map(([k, v]) => [k, v.name])) as Record<PlanId, string>} dev={process.env.NODE_ENV !== "production"} email={me.email} avatarConsent={!!brain.consent?.avatar} />
        </section>
      </div>

      <section className="card mt-6 p-5">
        <p className="tag mb-3">Cost to serve (internal)</p>
        <p className="mb-3 text-sm text-muted">So prices stay above cost. AI from real token counts; video and renders are estimates for local compute.</p>
        <table className="w-full text-sm">
          <thead><tr className="text-left text-muted"><th className="py-1 font-normal">Item</th><th className="font-normal">Count</th><th className="text-right font-normal">Cost (USD)</th></tr></thead>
          <tbody>
            {Object.entries(usage).map(([k, u]) => (
              <tr key={k} className="border-t border-line"><td className="py-1.5">{k}</td><td className="tabular-nums">{u.n}</td><td className="text-right tabular-nums">{u.cost.toFixed(4)}</td></tr>
            ))}
            <tr className="border-t border-line font-semibold"><td className="py-1.5">Total</td><td /><td className="text-right tabular-nums">{totalCost.toFixed(4)}</td></tr>
          </tbody>
        </table>
        <p className="mt-2 text-xs text-muted">Unit estimates: video ${UNIT_COST_USD.video} each, carousel ${UNIT_COST_USD.carousel}, avatar (when added) ≈ provider price per minute.</p>
      </section>

      <section className="card mt-6 grid gap-2 p-5 text-sm">
        <p className="tag mb-1">System</p>
        <p>AI writing: {aiEnabled() ? "connected (Claude Sonnet 5.5 for writing, Haiku 5.5 for checks)" : "not connected: set ANTHROPIC_API_KEY"}</p>
        <p>Video engine: {enginePython() ? "ready" : "not set up: set ENGINE_PYTHON"}</p>
        <p>Carousel renderer: {browserPath() ? "ready (headless Edge/Chrome)" : "no Chrome or Edge found: set BROWSER_PATH"}</p>
        <p>Google sign-in: {process.env.GOOGLE_CLIENT_ID ? "on" : "off: set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET"}</p>
        <p>Auto-posting: {zernioEnabled() ? `Zernio connected · publisher ${publisherStatus().running ? "running" : "not started"}${publisherStatus().lastRun ? `, last run ${new Date(publisherStatus().lastRun!).toLocaleTimeString()}` : ""}` : "off: set ZERNIO_API_KEY"}</p>
        <p>Email: {process.env.RESEND_API_KEY ? "Resend connected" : "off: set RESEND_API_KEY and EMAIL_FROM"}</p>
      </section>
    </>
  );
}
