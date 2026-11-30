// One pass of the background work: publish what's due, sync results, draft the week for autopilot users.
// Vercel Cron calls this (vercel.json) with "Authorization: Bearer $CRON_SECRET"; any other scheduler can too.
import { dbReady } from "@/db";
import { runAutopilot } from "@/lib/autopilot";
import { tick } from "@/lib/publish";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return Response.json({ error: "Set CRON_SECRET to enable the cron endpoint." }, { status: 503 });
  if (req.headers.get("authorization") !== `Bearer ${secret}`) return Response.json({ error: "Unauthorized" }, { status: 401 });
  await dbReady;
  const out: Record<string, unknown> = {};
  try { out.publish = await tick(); } catch (e) { out.publishError = e instanceof Error ? e.message : String(e); }
  try { out.autopilot = await runAutopilot(); } catch (e) { out.autopilotError = e instanceof Error ? e.message : String(e); }
  return Response.json({ ok: true, at: new Date().toISOString(), ...out });
}
