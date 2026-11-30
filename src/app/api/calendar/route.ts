import { ActionError, autofill } from "@/lib/actions";
import { apiUser, bad, loadBrain, unauthorized } from "@/lib/server";

// { action: "autofill", perWeek } -> fills the next open slots with approved drafts ("post 3 times a week")
export async function POST(req: Request) {
  const me = await apiUser();
  if (!me) return unauthorized();
  const b = await req.json().catch(() => ({}));
  if (b.action !== "autofill") return bad("Unknown action");
  const { brain, plan } = await loadBrain(me);
  try {
    return Response.json({ placed: await autofill(me, brain, plan, b.perWeek) });
  } catch (e) {
    return bad(e instanceof Error ? e.message : "Could not schedule.", e instanceof ActionError ? e.status : 500);
  }
}
