import { ActionError, editVideo } from "@/lib/actions";
import { apiUser, bad, loadBrain, unauthorized } from "@/lib/server";

// Chat edit on one clip: { "message": "faster, karaoke captions, no music" }
export async function POST(req: Request, { params }: { params: Promise<{ id: string; n: string }> }) {
  const me = await apiUser();
  if (!me) return unauthorized();
  const { id, n } = await params;
  const body = await req.json().catch(() => ({}));
  const { brain } = await loadBrain(me);
  try {
    return Response.json({ ok: true, ...(await editVideo(me, brain, id, Number(n), String(body.message || ""))) });
  } catch (e) {
    return bad(e instanceof Error ? e.message : "Edit failed", e instanceof ActionError ? e.status : 500);
  }
}
