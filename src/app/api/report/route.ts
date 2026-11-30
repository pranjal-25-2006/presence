import { weeklyReport } from "@/lib/report";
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
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: process.env.EMAIL_FROM, to: me.email, subject: r.subject, text: r.text }),
  });
  if (!res.ok) return bad(`Email failed (${res.status}).`, 502);
  return Response.json({ ok: true });
}
