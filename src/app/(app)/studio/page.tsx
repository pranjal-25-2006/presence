import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import Studio from "@/components/Studio";
import { FlowSteps, PageHead } from "@/components/ui";
import { enginePython } from "@/lib/jobs";
import { viaWorker } from "@/lib/worker";
import { aiEnabled } from "@/lib/ai";
import { defaultPlan } from "@/lib/videoPlan";
import { loadBrain, requireUser } from "@/lib/server";

export default async function StudioPage({ searchParams }: { searchParams: Promise<{ draft?: string; upload?: string; brief?: string; template?: string }> }) {
  const me = await requireUser();
  const { brain, plan } = await loadBrain(me);
  const { draft: draftId, upload, brief, template } = await searchParams;
  const d = draftId ? await db.query.draft.findFirst({ where: and(eq(schema.draft.id, draftId), eq(schema.draft.userId, me.id)) }) : null;
  return (
    <>
      <FlowSteps at={3} />
      <PageHead kicker="Step 3 · Make a video" title={<>What should Pip <span className="serif normal-case text-accent">edit</span>?</>}
        hint={d ? "Your idea is ready below. Tap Edit, then record it or pick a video." : "Add a video or record one, say how you want it, and tap Edit."} />
      {!enginePython() && !viaWorker() && <p className="note warn mb-6">Video editing isn&apos;t switched on for this site yet. Everything else works.</p>}
      <Studio draft={d ? { id: d.id, title: d.title, body: d.body } : null} startUpload={upload === "1"} plan={plan} ai={aiEnabled()} initialBrief={(brief ?? "").slice(0, 500)} initialTemplate={template ?? ""}
        base={defaultPlan({ captionStyle: brain.kit.captionStyle, lowerThird: brain.kit.lowerThird, intro: brain.kit.intro, outro: brain.kit.outro })} />
    </>
  );
}
