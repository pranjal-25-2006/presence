import { createVideoPost } from "@/lib/videoPost";
import { apiUser, bad, loadBrain, unauthorized } from "@/lib/server";

// POST: make clip n of this video into a post (caption from what you say in it) -> { id } of the draft
export async function POST(_req: Request, { params }: { params: Promise<{ id: string; n: string }> }) {
  const me = await apiUser();
  if (!me) return unauthorized();
  const { id, n } = await params;
  const { brain } = await loadBrain(me);
  try {
    return Response.json({ id: await createVideoPost(me, brain, id, Math.max(1, Number(n) | 0)) });
  } catch (e) {
    return bad(e instanceof Error ? e.message : "Couldn't make the post.", 400);
  }
}
