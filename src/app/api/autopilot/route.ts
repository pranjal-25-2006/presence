import { isoWeek } from "@/lib/brain";
import { approveWeek, draftWeek, pendingWeek, setAutopilot } from "@/lib/autopilot";
import { apiUser, bad, loadBrain, saveBrain, unauthorized } from "@/lib/server";

export async function GET() {
  const me = await apiUser();
  if (!me) return unauthorized();
  const { brain } = await loadBrain(me);
  const pending = await pendingWeek(me.id);
  return Response.json({ autopilot: brain.autopilot ?? { on: false }, cadence: brain.cadence, pending: pending.map((d) => ({ id: d.id, kind: d.kind, title: d.title, at: d.scheduledAt, flags: d.data.flags ?? [] })) });
}

/** { action: "on" | "off" | "draft" | "approve", ids?: string[] } */
export async function POST(req: Request) {
  const me = await apiUser();
  if (!me) return unauthorized();
  const body = (await req.json().catch(() => ({}))) as { action?: string; ids?: string[] };
  const { brain, plan } = await loadBrain(me);
  const week = isoWeek();
  try {
    if (body.action === "off") return Response.json({ autopilot: await setAutopilot(me, brain, false) });
    if (body.action === "approve") {
      const r = await approveWeek(me, plan, body.ids);
      if (!r.approved) return bad("Nothing waiting for approval this week.");
      return Response.json(r);
    }
    if (body.action === "on" || body.action === "draft") {
      if (!brain.onboarded && !brain.pillars.length) return bad("Finish your brand profile first: the week is drafted from it.");
      if (body.action === "on") await setAutopilot(me, brain, true);
      // turning it on (or asking) drafts this week right away, once
      if (body.action === "draft" || brain.autopilot?.lastWeek !== week) {
        const r = await draftWeek(me, brain, plan);
        brain.autopilot = { ...(brain.autopilot ?? { on: false }), lastWeek: week, lastRun: new Date().toISOString(), lastNote: r.note };
        await saveBrain(me, brain);
        return Response.json({ autopilot: brain.autopilot, ...r });
      }
      return Response.json({ autopilot: brain.autopilot, made: [], note: brain.autopilot?.lastNote ?? "" });
    }
    return bad("Unknown action");
  } catch (e) {
    return bad(e instanceof Error ? e.message : "Autopilot failed.", 500);
  }
}
