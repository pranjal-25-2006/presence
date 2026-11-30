"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { api, KIND_LABEL } from "@/lib/client";
import { IDEA_TYPES } from "@/lib/brain";

const KINDS = ["linkedin", "x", "thread", "instagram", "carousel", "script", "quote"];

export default function NewDraft({ pillars }: { pillars: string[] }) {
  const router = useRouter();
  const [kind, setKind] = useState("linkedin");
  const [title, setTitle] = useState("");
  const [angle, setAngle] = useState("");
  const [type, setType] = useState("lesson");
  const [pillar, setPillar] = useState(pillars[0] ?? "");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function go(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setErr("");
    try {
      const body = kind === "quote" ? { kind, quote: { text: title }, idea: { title, hook: title, angle, type, pillar } } : { kind, idea: { title, hook: title, angle, type, pillar } };
      const { id } = await api<{ id: string }>("/api/drafts", { body });
      router.push(`/create/${id}`);
    } catch (x) { setErr((x as Error).message); setBusy(false); }
  }

  return (
    <form onSubmit={go} className="card grid gap-3 p-5">
      <p className="tag">Start from scratch</p>
      <div className="flex flex-wrap gap-1.5">
        {KINDS.map((k) => <button type="button" key={k} onClick={() => setKind(k)} className={`chip ${kind === k ? "chip-on" : "hover:text-text"}`}>{KIND_LABEL[k]}</button>)}
      </div>
      <input className="field" required placeholder={kind === "quote" ? "The line for the card" : "What's it about? e.g. Why I stopped doing sales calls on Mondays"} value={title} onChange={(e) => setTitle(e.target.value)} />
      {kind !== "quote" && <textarea className="field min-h-20" placeholder="Anything to include: the story, the point, a detail only you know (optional)" value={angle} onChange={(e) => setAngle(e.target.value)} />}
      <div className="flex flex-wrap gap-2">
        <select className="field !w-auto" value={type} onChange={(e) => setType(e.target.value)} aria-label="Idea type">
          {Object.entries(IDEA_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        {pillars.length > 0 && (
          <select className="field !w-auto" value={pillar} onChange={(e) => setPillar(e.target.value)} aria-label="Pillar">
            {pillars.map((p) => <option key={p}>{p}</option>)}
          </select>
        )}
        <button className="btn btn-accent ml-auto" disabled={busy || !title.trim()}>{busy ? "Writing…" : "Write it"}</button>
      </div>
      {err && <p className="text-sm text-danger" role="alert">{err}</p>}
    </form>
  );
}
