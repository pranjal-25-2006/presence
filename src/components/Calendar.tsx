"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { api, KIND_LABEL, POST_TIMES } from "@/lib/client";
import { usePipDone } from "./pip/AskPip";

type D = { id: string; kind: string; title: string; body: string; status: string; scheduledAt: string | null; postedAt: string | null; data?: { autoPost?: boolean; publish?: { status: string } } };

const startOfWeek = (x: Date) => { const d = new Date(x); const k = (d.getDay() + 6) % 7; d.setDate(d.getDate() - k); d.setHours(0, 0, 0, 0); return d; };
const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export default function Calendar({ cadence }: { cadence: number }) {
  const [drafts, setDrafts] = useState<D[]>([]);
  const [view, setView] = useState<"week" | "month">("week");
  const [anchor, setAnchor] = useState(() => new Date());
  const [over, setOver] = useState<string>("");
  const [perWeek, setPerWeek] = useState(cadence);
  const [msg, setMsg] = useState("");
  const [drag, setDrag] = useState<string>("");

  const load = async () => setDrafts((await api<{ drafts: D[] }>("/api/drafts")).drafts);
  useEffect(() => { void load(); }, []);
  usePipDone(() => void load());

  const days = useMemo(() => {
    if (view === "week") { const s = startOfWeek(anchor); return Array.from({ length: 7 }, (_, i) => { const d = new Date(s); d.setDate(s.getDate() + i); return d; }); }
    const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
    const s = startOfWeek(first);
    return Array.from({ length: 42 }, (_, i) => { const d = new Date(s); d.setDate(s.getDate() + i); return d; });
  }, [view, anchor]);

  const onDay = (day: Date) => drafts.filter((d) => { const at = d.scheduledAt ?? (d.status === "posted" ? d.postedAt : null); return at && sameDay(new Date(at), day); });
  const tray = drafts.filter((d) => d.status === "approved" && !d.scheduledAt);
  const drafting = drafts.filter((d) => d.status === "draft").length;

  async function dropOn(day: Date) {
    const d = drafts.find((x) => x.id === drag);
    setOver(""); setDrag("");
    if (!d || d.status === "posted") return;
    const at = new Date(day);
    if (d.scheduledAt) { const old = new Date(d.scheduledAt); at.setHours(old.getHours(), old.getMinutes(), 0, 0); }
    else at.setHours((POST_TIMES[d.kind] ?? POST_TIMES.linkedin).hour, 0, 0, 0);
    setDrafts((xs) => xs.map((x) => (x.id === d.id ? { ...x, scheduledAt: at.toISOString(), status: "scheduled" } : x)));
    await api(`/api/drafts/${d.id}`, { method: "PATCH", body: { scheduledAt: at.toISOString() } });
  }
  async function unschedule(id: string) {
    await api(`/api/drafts/${id}`, { method: "PATCH", body: { status: "approved" } });
    await load();
  }
  async function autofill() {
    setMsg("");
    try {
      const r = await api<{ placed: unknown[] }>("/api/calendar", { body: { action: "autofill", perWeek } });
      setMsg(`Scheduled ${r.placed.length} draft${r.placed.length === 1 ? "" : "s"}.`);
      await load();
    } catch (e) { setMsg((e as Error).message); }
  }
  const shift = (n: number) => { const d = new Date(anchor); if (view === "week") d.setDate(d.getDate() + 7 * n); else d.setMonth(d.getMonth() + n); setAnchor(d); };
  const today = new Date();
  const label = view === "week" ? `${days[0].toLocaleDateString("en-GB", { month: "short", day: "numeric" })} – ${days[6].toLocaleDateString("en-GB", { month: "short", day: "numeric" })}` : anchor.toLocaleDateString("en-GB", { month: "long", year: "numeric" });

  const Item = ({ d }: { d: D }) => (
    <div draggable={d.status !== "posted"} onDragStart={() => setDrag(d.id)} className={`cal-item ${d.status === "posted" ? "opacity-60" : ""}`}>
      <Link href={`/create/${d.id}`} className="block">
        <span className="block text-[.65rem] text-muted">{d.scheduledAt ? new Date(d.scheduledAt).toLocaleTimeString("en-GB", { hour: "numeric", minute: "2-digit" }) : ""} {KIND_LABEL[d.kind]}{d.status === "posted" ? " · posted" : d.data?.publish?.status === "failed" ? " · didn't post" : d.data?.autoPost ? " · auto" : ""}</span>
        <span className="line-clamp-2">{d.title || d.body.slice(0, 50)}</span>
      </Link>
      {d.status === "scheduled" && <button className="mt-1 text-[.65rem] text-muted hover:text-text" onClick={() => unschedule(d.id)}>Unschedule</button>}
    </div>
  );

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_16rem]">
      <div className="min-w-0">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <button className="btn btn-ghost btn-sm" onClick={() => shift(-1)} aria-label="Previous">←</button>
          <button className="btn btn-ghost btn-sm" onClick={() => setAnchor(new Date())}>Today</button>
          <button className="btn btn-ghost btn-sm" onClick={() => shift(1)} aria-label="Next">→</button>
          <span className="ml-2 font-semibold">{label}</span>
          <span className="ml-auto flex gap-1">
            <button className={`chip ${view === "week" ? "chip-on" : ""}`} onClick={() => setView("week")}>Week</button>
            <button className={`chip ${view === "month" ? "chip-on" : ""}`} onClick={() => setView("month")}>Month</button>
          </span>
        </div>
        <div className={`grid gap-2 ${view === "week" ? "grid-cols-1 sm:grid-cols-7" : "grid-cols-7"}`}>
          {view === "month" && DAYS.map((d) => <p key={d} className="tag text-center">{d}</p>)}
          {days.map((day) => {
            const key = day.toDateString();
            const items = onDay(day);
            const dim = view === "month" && day.getMonth() !== anchor.getMonth();
            return (
              <div key={key} onDragOver={(e) => { e.preventDefault(); setOver(key); }} onDragLeave={() => setOver("")} onDrop={() => dropOn(day)}
                className={`cal-day grid content-start gap-1.5 ${over === key ? "drop" : ""} ${dim ? "opacity-40" : ""} ${view === "month" ? "!min-h-24 !p-1.5" : ""}`}>
                <p className={`text-xs ${sameDay(day, today) ? "font-semibold text-accent" : "text-muted"}`}>{view === "week" ? `${DAYS[(day.getDay() + 6) % 7]} ${day.getDate()}` : day.getDate()}</p>
                {items.map((d) => <Item key={d.id} d={d} />)}
              </div>
            );
          })}
        </div>
        <p className="mt-3 text-xs text-muted">Drag a draft onto a day to schedule it, or between days to move it. Times start from common posting windows (weekday mornings for LinkedIn, lunchtime for X, evenings for Instagram) until your own results say otherwise.</p>
      </div>

      <aside className="grid content-start gap-3">
        <div className="card grid gap-3 p-4">
          <p className="tag">Queue</p>
          <label className="lab">Post this many times a week
            <input type="number" min={1} max={7} className="field" value={perWeek} onChange={(e) => setPerWeek(Math.max(1, Math.min(7, +e.target.value || 1)))} />
          </label>
          <button data-pip="autofill" className="btn" onClick={autofill} disabled={!tray.length}>Fill the next slots</button>
          {msg && <p className="text-sm text-muted" role="status">{msg}</p>}
        </div>
        <div className="card grid gap-2 p-4">
          <p className="tag">Approved, not scheduled · {tray.length}</p>
          {tray.length ? tray.map((d) => <Item key={d.id} d={d} />) : <p className="text-sm text-muted">Nothing approved. {drafting ? <Link className="underline" href="/create">{drafting} draft{drafting === 1 ? "" : "s"} waiting</Link> : <Link className="underline" href="/ideas">Pick an idea</Link>}.</p>}
        </div>
        <div className="note">
          <p className="text-text">Auto-posting</p>
          <p className="mt-1">Drafts marked “auto” post themselves at their time to the accounts you connected in <Link href="/calendar#accounts" className="underline">Your social accounts</Link> above. Everything else stays copy + download.</p>
        </div>
      </aside>
    </div>
  );
}
