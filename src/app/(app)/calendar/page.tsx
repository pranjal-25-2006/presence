import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import Calendar from "@/components/Calendar";
import SocialAccounts from "@/components/SocialAccounts";
import { FlowSteps, PageHead } from "@/components/ui";
import { loadBrain, requireUser } from "@/lib/server";

export default async function CalendarPage() {
  const me = await requireUser();
  const { brain } = await loadBrain(me);
  const accounts = await db.select({ id: schema.socialAccount.id }).from(schema.socialAccount)
    .where(and(eq(schema.socialAccount.userId, me.id), eq(schema.socialAccount.active, true)));
  return (
    <>
      <FlowSteps at={4} />
      <PageHead kicker="Step 4 · Post" title={<>Post to your <span className="serif normal-case text-accent">socials</span></>}
        hint="Connect your accounts once. Then approved posts and videos go out by themselves at their time." />
      <details id="accounts" data-pip="accounts" className="card mb-6 scroll-mt-24 p-4 sm:p-5" open={accounts.length === 0}>
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
          <span>
            <span className="block font-semibold">Your social accounts</span>
            <span className="block text-sm text-muted">{accounts.length ? `${accounts.length} connected. Tap to add or remove.` : "Instagram, LinkedIn, YouTube, X, TikTok, Threads, Facebook"}</span>
          </span>
          <span aria-hidden className="text-muted">▾</span>
        </summary>
        <div className="mt-4"><SocialAccounts /></div>
      </details>
      <Calendar cadence={brain.cadence} />
    </>
  );
}
