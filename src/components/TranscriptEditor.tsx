"use client";
// Edit the video by editing its words (like Descript / Vizard): click a word to cut it, click a greyed
// word Pip removed to bring it back, click outside words to make the clip start earlier or end later,
// and switch to "Fix captions" to correct a misheard word. Apply re-renders the clip in every format.
import { Icon as Iconify } from "@iconify/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/client";

type Word = { i: number; w: string; orig: string; s: number; state: "kept" | "auto" | "cut" | "outside" | "trimmed"; back?: boolean };
type Data = { start_word: number; end_word: number; words: Word[] };

export default function TranscriptEditor({ id, clip, busy, onApplied }: { id: string; clip: number; busy: boolean; onApplied: () => void }) {
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState("");
  const [mode, setMode] = useState<"cut" | "fix">("cut");
  const [drop, setDrop] = useState<Set<number>>(new Set());
  const [keep, setKeep] = useState<Set<number>>(new Set());
  const [fix, setFix] = useState<Record<number, string>>({});
  const [range, setRange] = useState<[number, number]>([0, 0]);
  const [editing, setEditing] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const last = useRef<number | null>(null);

  const load = useCallback(async () => {
    setErr("");
    try {
      const d = await api<Data>(`/api/projects/${id}/clips/${clip}/transcript`);
      setData(d);
      setRange([d.start_word, d.end_word]);
      setDrop(new Set(d.words.filter((w) => w.state === "cut").map((w) => w.i)));
      setKeep(new Set(d.words.filter((w) => w.back).map((w) => w.i)));
      setFix(Object.fromEntries(d.words.filter((w) => w.w !== w.orig).map((w) => [w.i, w.w])));
    } catch (e) { setErr((e as Error).message); setData(null); }
  }, [id, clip]);
  // reload when the clip changes or an edit finishes
  useEffect(() => { if (!busy) void load(); }, [load, busy]);

  const state = (w: Word): "kept" | "auto" | "cut" | "outside" => {
    if (w.i < range[0] || w.i > range[1]) return "outside";
    if (drop.has(w.i)) return "cut";
    const auto = w.state === "auto" || w.state === "trimmed" || w.back;
    return auto && !keep.has(w.i) ? "auto" : "kept";
  };
  const dirty = data && (range[0] !== data.start_word || range[1] !== data.end_word
    || [...drop].sort().join() !== data.words.filter((w) => w.state === "cut").map((w) => w.i).sort().join()
    || [...keep].sort().join() !== data.words.filter((w) => w.back).map((w) => w.i).sort().join()
    || JSON.stringify(Object.entries(fix).filter(([, v]) => v.trim()).sort()) !== JSON.stringify(data.words.filter((w) => w.w !== w.orig).map((w) => [String(w.i), w.w]).sort()));

  function toggle(set: Set<number>, ids: number[], on: boolean) {
    const n = new Set(set);
    for (const i of ids) { if (on) n.add(i); else n.delete(i); }
    return n;
  }
  function click(w: Word, shift: boolean) {
    if (busy) return;
    const st = state(w);
    if (mode === "fix") { if (st !== "outside") setEditing(w.i); return; }
    if (st === "outside") {
      if (w.i < range[0]) setRange([w.i, range[1]]); else setRange([range[0], w.i]);
      return;
    }
    // shift-click: the whole run from the last clicked word gets the same treatment
    const ids = shift && last.current !== null ? Array.from({ length: Math.abs(w.i - last.current) + 1 }, (_, k) => Math.min(w.i, last.current!) + k).filter((i) => i >= range[0] && i <= range[1]) : [w.i];
    last.current = w.i;
    if (st === "auto") setKeep(toggle(keep, ids, true));
    else if (st === "cut") setDrop(toggle(drop, ids, false));
    else if (w.back || keep.has(w.i)) setKeep(toggle(keep, ids, false));
    else setDrop(toggle(drop, ids, true));
  }
  async function apply() {
    setSaving(true); setErr("");
    try {
      await api(`/api/projects/${id}/clips/${clip}/transcript`, { body: { drop: [...drop], keep: [...keep], fix, start_word: range[0], end_word: range[1] } });
      onApplied();
    } catch (e) { setErr((e as Error).message); }
    setSaving(false);
  }

  if (err && !data) return <div className="card p-4"><p className="tag mb-2">Transcript</p><p className="text-sm text-muted">{err}</p></div>;
  if (!data) return <div className="card p-4"><p className="tag mb-2">Transcript</p><p className="text-sm text-muted" role="status">Reading the transcript…</p></div>;

  const words = data.words.filter((w) => Math.abs(w.i - (w.i < range[0] ? range[0] : range[1])) <= 12 || (w.i >= range[0] && w.i <= range[1]));
  const cutN = [...drop].filter((i) => i >= range[0] && i <= range[1]).length;
  const fixN = Object.values(fix).filter((v) => v.trim()).length;
  return (
    <section className="card grid gap-3 p-4" aria-label="Transcript editor" data-pip="transcript">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="tag">Edit by text</p>
        <div className="flex gap-1" role="tablist" aria-label="Mode">
          <button role="tab" aria-selected={mode === "cut"} className={`chip ${mode === "cut" ? "chip-on" : "hover:text-text"}`} onClick={() => { setMode("cut"); setEditing(null); }}><Iconify icon="solar:scissors-linear" />Cut words</button>
          <button role="tab" aria-selected={mode === "fix"} className={`chip ${mode === "fix" ? "chip-on" : "hover:text-text"}`} onClick={() => setMode("fix")}><Iconify icon="solar:pen-linear" />Fix captions</button>
        </div>
      </div>
      <p className="text-xs text-muted">{mode === "cut"
        ? "Click a word to cut it (shift-click for a run). Grey words were removed by Pip: click to bring them back. Faded words outside the clip: click to start earlier or end later."
        : "Click a word to correct its spelling in the captions. The audio stays the same."}</p>
      <div className={`tx no-scrollbar ${busy ? "opacity-50" : ""}`}>
        {words.map((w) => {
          const st = state(w);
          const text = fix[w.i]?.trim() || w.orig;
          if (editing === w.i) {
            return (
              <input key={w.i} autoFocus className="tx-input" defaultValue={text} aria-label={`Fix “${w.orig}”`} size={Math.max(3, text.length + 1)}
                onBlur={(e) => { setFix({ ...fix, [w.i]: e.target.value === w.orig ? "" : e.target.value }); setEditing(null); }}
                onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") setEditing(null); }} />
            );
          }
          return (
            <button key={w.i} type="button" className={`tx-w is-${st} ${fix[w.i]?.trim() ? "is-fixed" : ""}`} onClick={(e) => click(w, e.shiftKey)}
              title={st === "outside" ? (w.i < range[0] ? "Start the clip here" : "End the clip here") : st === "auto" ? "Removed by Pip: click to bring back" : st === "cut" ? "Cut: click to keep" : fix[w.i] ? `Was “${w.orig}”` : undefined}>
              {w.i === range[0] && <span className="tx-mark" aria-hidden>[</span>}{text}{w.i === range[1] && <span className="tx-mark" aria-hidden>]</span>}
            </button>
          );
        })}
      </div>
      {err && <p className="text-sm text-danger" role="alert">{err}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-muted">{busy ? "Rendering your edit…" : [cutN && `${cutN} cut`, keep.size && `${keep.size} brought back`, fixN && `${fixN} fixed`, (range[0] !== data.start_word || range[1] !== data.end_word) && "new start/end"].filter(Boolean).join(" · ") || "No changes yet"}</span>
        <div className="ml-auto flex gap-2">
          <button className="btn btn-ghost btn-sm" disabled={!dirty || busy} onClick={() => void load()}>Reset</button>
          <button className="btn btn-accent btn-sm" disabled={!dirty || busy || saving} onClick={apply}>{saving ? "Sending…" : "Apply edits"}</button>
        </div>
      </div>
    </section>
  );
}
