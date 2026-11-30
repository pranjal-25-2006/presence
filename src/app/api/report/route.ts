import { weeklyReport } from "@/lib/report";
import { sendEmail } from "@/lib/email";
import { apiUser, bad, unauthorized } from "@/lib/server";

export async function GET() {
  const me = await apiUser();
  if (!me) return unauthorized();
  return Response.json({ ...(await weeklyReport(me.id, me.name)), canSend: !!(process.env.RESEND_API_KEY && process.env.EMAIL_FROM) });
}

// Sends the weekly report to the signed-in user (needs RESEND_API_KEY and EMAIL_FROM).
export async function POST() {
  const me = await apiUser();
  if (!me) return unauthorized();
  if (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM) return bad("Connect Resend to send email: set RESEND_API_KEY and EMAIL_FROM.", 503);
  const r = await weeklyReport(me.id, me.name);
  try { await sendEmail(me.email, r.subject, r.text); } catch (e) { return bad(e instanceof Error ? e.message : "Email failed.", 502); }
  return Response.json({ ok: true });
}
