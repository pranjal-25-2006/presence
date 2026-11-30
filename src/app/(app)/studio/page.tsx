import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import Studio from "@/components/Studio";
import { PageHead } from "@/components/ui";
import { enginePython } from "@/lib/jobs";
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
      <PageHead kicker="Studio" title={<>What should Pip <span className="serif normal-case text-accent">edit</span>?</>} />
      {!enginePython() && <p className="note warn mb-6">{process.env.VERCEL
        ? "Video editing isn't available on this hosted server yet: it needs the video worker (Python, ffmpeg and Whisper), which runs on its own machine. Everything else works here."
        : "The video engine isn't set up on this server. Set ENGINE_PYTHON in .env.local to a Python that has the engine's packages."}</p>}
      <Studio draft={d ? { id: d.id, title: d.title, body: d.body } : null} startUpload={upload === "1"} plan={plan} ai={aiEnabled()} initialBrief={(brief ?? "").slice(0, 500)} initialTemplate={template ?? ""}
        base={defaultPlan({ captionStyle: brain.kit.captionStyle, lowerThird: brain.kit.lowerThird, intro: brain.kit.intro, outro: brain.kit.outro })} />
    </>
  );
}
