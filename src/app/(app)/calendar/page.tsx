import Calendar from "@/components/Calendar";
import { PageHead } from "@/components/ui";
import { loadBrain, requireUser } from "@/lib/server";

export default async function CalendarPage() {
  const me = await requireUser();
  const { brain } = await loadBrain(me);
  return (
    <>
      <PageHead kicker="Calendar" title={<>Plan the <span className="serif normal-case text-accent">week</span></>} />
      <Calendar cadence={brain.cadence} />
    </>
  );
}
