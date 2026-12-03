"use client";
// Weekly autopilot on the home page: Pip drafts the week, the user approves it in one tap.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, fmtDate, KIND_LABEL } from "@/lib/client";
import { Icon } from "@/components/ui";

type Pending = { id: string; kind: string; title: string; at: string | null; flags: string[] };
type State = { autopilot: { on: boolean; lastNote?: string; lastRun?: string }; cadence: number; pending: Pending[] };

export default function AutopilotCard() {
  const router = useRouter();
  const [s, setS] = useState<State | null>(null);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");

  const load = () => api<State>("/api/autopilot").then(setS).catch(() => setS(null));
  useEffect(() => {
    load();
    const h = () => load();
    window.addEventListener("pip:done", h);
    return () => window.removeEventListener("pip:done", h);
  }, []);

  const act = async (action: string, ids?: string[]) => {
    setBusy(action); setMsg("");
    try {
      const r = await api<{ note?: string; approved?: number; moved?: number; autoPost?: boolean }>("/api/autopilot", { method: "POST", body: { action, ids } });
      if (action === "approve") {
        setMsg(`Approved ${r.approved}. ${r.autoPost ? "They'll post themselves on the day." : "They're on the calendar; connect your accounts on the Post page to post automatically."}${r.moved ? ` ${r.moved} moved to tomorrow because the day had passed.` : ""}`);
      } else if (r.note) setMsg(r.note);
      await load();
      router.refresh();
    } catch (e) { setMsg(e instanceof Error ? e.message : "Something went wrong."); }
    setBusy("");
  };

  if (!s) return null;
  const on = s.autopilot.on;
  const confirm = s.pending.filter((p) => p.flags.some((f) => f.startsWith("Confirm:") || f.toLowerCase().includes("number"))).length;

  return (
    <section className="card min-w-0 p-5" data-pip="autopilot">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="tag mb-2 flex items-center gap-2"><Icon name="sparkle" className="h-4 w-4 text-accent" />Weekly autopilot</p>
          <h2 className="font-semibold">{on ? `Pip drafts your ${s.cadence} posts every Monday.` : "Let Pip draft your week every Monday."}</h2>
          <p className="mt-1 text-sm text-muted">{on ? "You approve them in one tap. Nothing posts without your OK." : `It writes ${s.cadence} posts from your brand profile and pencils them into the calendar. Nothing posts until you approve.`}</p>
        </div>
        <button role="switch" aria-checked={on} aria-label="Weekly autopilot" disabled={!!busy} onClick={() => act(on ? "off" : "on")}
          className={`relative h-7 w-12 flex-none rounded-full border transition ${on ? "border-accent bg-accent" : "border-line bg-surface-2"}`}>
          <span className={`absolute top-0.5 h-5 w-5 rounded-full transition-all ${on ? "left-[1.45rem] bg-[var(--on-accent)]" : "left-0.5 bg-muted"}`} />
        </button>
      </div>

      {s.pending.length > 0 && (
        <div className="mt-4 grid gap-3">
          <ul className="grid grid-cols-[minmax(0,1fr)] gap-2">
            {s.pending.map((p) => (
              <li key={p.id}><Link href={`/create/${p.id}`} className="flex items-center gap-3 rounded-xl border border-line px-3 py-2.5 hover:border-muted">
                <span className="w-24 flex-none text-xs text-muted">{fmtDate(p.at, true)}</span>
                <span className="min-w-0 flex-1 truncate text-sm">{p.title}</span>
                <span className="chip">{KIND_LABEL[p.kind] ?? p.kind}</span>
              </Link></li>
            ))}
          </ul>
          {confirm > 0 && <p className="text-xs text-muted">{confirm} of these {confirm === 1 ? "has" : "have"} a line to check (a number or claim). Open {confirm === 1 ? "it" : "them"} before approving.</p>}
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-accent" disabled={!!busy} onClick={() => act("approve")}>{busy === "approve" ? "Approving…" : `Approve all ${s.pending.length}`}</button>
            <Link href="/calendar" className="btn btn-ghost">See the calendar</Link>
          </div>
        </div>
      )}

      {!s.pending.length && on && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button className="btn btn-ghost" disabled={!!busy} onClick={() => act("draft")}>{busy === "draft" ? "Drafting…" : "Draft the rest of this week now"}</button>
          {s.autopilot.lastNote && <p className="text-sm text-muted">{s.autopilot.lastNote}</p>}
        </div>
      )}
      {busy && busy !== "approve" && <p className="mt-3 text-sm text-muted" role="status">Pip is writing your week…</p>}
      {msg && !busy && <p className="mt-3 text-sm" role="status">{msg}</p>}
    </section>
  );
}
