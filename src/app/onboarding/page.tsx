import Onboarding from "@/components/Onboarding";
import { loadBrain, requireUser } from "@/lib/server";

// /onboarding: three quick questions. /onboarding?more=1: the optional rest (opinions, story, samples, look).
export default async function OnboardingPage({ searchParams }: { searchParams: Promise<{ restart?: string; more?: string }> }) {
  const me = await requireUser();
  const { brain } = await loadBrain(me);
  const { restart, more } = await searchParams;
  return <Onboarding initial={restart ? { ...brain, step: 0 } : brain} more={!!more} />;
}
