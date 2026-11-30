import Onboarding from "@/components/Onboarding";
import { loadBrain, requireUser } from "@/lib/server";

export default async function OnboardingPage({ searchParams }: { searchParams: Promise<{ restart?: string }> }) {
  const me = await requireUser();
  const { brain } = await loadBrain(me);
  const { restart } = await searchParams;
  return <Onboarding initial={restart ? { ...brain, step: 0 } : brain} />;
}
