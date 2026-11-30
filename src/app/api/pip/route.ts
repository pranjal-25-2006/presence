import { loadAttachments } from "@/lib/attachments";
import { runPip } from "@/lib/pip";
import { apiUser, bad, loadBrain, unauthorized } from "@/lib/server";

// The assistant behind every prompt box: { message, attachments?: id[], context: { path, draftId?, projectId?, clip? } }
export const maxDuration = 300;

export async function POST(req: Request) {
  const me = await apiUser();
  if (!me) return unauthorized();
  const b = await req.json().catch(() => ({}));
  const c = b.context ?? {};
  if (typeof b.message !== "string") return bad("message is required");
  const { brain, plan } = await loadBrain(me);
  const ctx = {
    path: String(c.path || "/home").slice(0, 200),
    draftId: typeof c.draftId === "string" ? c.draftId : undefined,
    projectId: typeof c.projectId === "string" ? c.projectId : undefined,
    clip: Number(c.clip) || undefined,
  };
  return Response.json(await runPip(me, brain, plan, b.message, ctx, undefined, await loadAttachments(me.id, b.attachments)));
}
