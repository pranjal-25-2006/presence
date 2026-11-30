import Link from "next/link";
import BrainEditor from "@/components/BrainEditor";
import { PageHead } from "@/components/ui";
import { aiEnabled } from "@/lib/ai";
import { brainScore } from "@/lib/brain";
import { loadBrain, requireUser } from "@/lib/server";

export default async function BrainPage() {
  const me = await requireUser();
  const { brain } = await loadBrain(me);
  return (
    <>
      <PageHead kicker="Brand Brain" title={<>What we <span className="serif normal-case text-accent">know</span> about you</>}>
        <Link href="/onboarding?restart=1" className="btn btn-ghost btn-sm">Redo the interview</Link>
      </PageHead>
      <BrainEditor initial={brain} ai={aiEnabled()} score={brainScore(brain)} />
    </>
  );
}
