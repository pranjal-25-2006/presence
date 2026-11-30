import { ActionError, editDraft } from "@/lib/actions";
import { aiOffMessage } from "@/lib/create";
import { apiUser, bad, loadBrain, unauthorized } from "@/lib/server";

// Plain-words edit: { instruction: "shorter" } (carousels: "make slide 3 punchier")
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await apiUser();
  if (!me) return unauthorized();
  const { instruction } = await req.json().catch(() => ({}));
  const { brain } = await loadBrain(me);
  try {
    return Response.json(await editDraft(me, brain, (await params).id, String(instruction || "")));
  } catch (e) {
    return bad(aiOffMessage(e), e instanceof ActionError ? e.status : 502);
  }
}
