"use client";
import { useState } from "react";
import { api } from "@/lib/client";
import { Connect } from "./ui";

export default function SendReport({ canSend }: { canSend: boolean }) {
  const [msg, setMsg] = useState("");
  if (!canSend) return <div className="mt-3"><Connect what="Resend (email)">Set RESEND_API_KEY and EMAIL_FROM to send this every Monday.</Connect></div>;
  return (
    <div className="mt-3 flex items-center gap-3">
      <button className="btn btn-ghost btn-sm" onClick={async () => { try { await api("/api/report", { method: "POST" }); setMsg("Sent to your inbox."); } catch (e) { setMsg((e as Error).message); } }}>Send it to me now</button>
      <span className="text-sm text-muted" role="status">{msg}</span>
    </div>
  );
}
