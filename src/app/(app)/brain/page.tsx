import Link from "next/link";
import BrainEditor from "@/components/BrainEditor";
import { PageHead } from "@/components/ui";
import { aiEnabled } from "@/lib/ai";
import { brainScore } from "@/lib/brain";
import { loadBrain, requireUser } from "@/lib/server";

export default async function BrainPage({ searchParams }: { searchParams: Promise<{ saved?: string }> }) {
  const me = await requireUser();
  const { brain } = await loadBrain(me);
  const { saved } = await searchParams;
  return (
    <>
      <PageHead kicker="My brand" title={<>What we <span className="serif normal-case text-accent">know</span> about you</>}
        hint="Everything Pip writes comes from this page. The more you add, the more your posts sound like you. Connect your social accounts here too.">
        <Link href="/onboarding?more=1" className="btn btn-accent btn-sm">Make posts sound more like me</Link>
      </PageHead>
      {saved && <p className="note mb-6" role="status">Saved. Your next ideas and posts use what you just added.</p>}
      <BrainEditor initial={brain} ai={aiEnabled()} score={brainScore(brain)} />
    </>
  );
}
