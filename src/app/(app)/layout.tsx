import AppNav from "@/components/AppNav";
import PipDock from "@/components/pip/PipDock";
import Spotlight from "@/components/pip/Spotlight";
import { PLANS, creditBalance, loadBrain, requireUser } from "@/lib/server";
import { ephemeralDb } from "@/db";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const me = await requireUser();
  const { plan } = await loadBrain(me);
  const { left } = await creditBalance(me.id);
  return (
    <div className="min-h-screen">
      <AppNav email={me.email} plan={PLANS[plan].name} credits={left} />
      <PipDock />
      <Spotlight />
      <main className="mx-auto max-w-6xl px-4 pb-32 pt-5 sm:px-8 lg:pb-16 lg:pl-[17rem] lg:pt-10">
        {ephemeralDb && <p className="note warn mb-6">Preview server: there&apos;s no database connected yet, so accounts and everything you make can reset at any time. Don&apos;t put real work here until a database is connected.</p>}
        {children}
      </main>
    </div>
  );
}
