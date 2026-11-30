"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import { usePipDone } from "./pip/AskPip";
import { FORMATS, IDEA_TYPES } from "@/lib/brain";

type Idea = { id: string; title: string; hook: string; angle: string; pillar: string; type: string; format: string; source: string; status: string };
const SOURCE: Record<string, string> = { brain: "From your Brain", ai: "AI", mined: "Mined from your content", performance: "Based on what worked", manual: "Yours" };
const TURN = ["linkedin", "x", "thread", "instagram", "carousel", "video", "quote"];

export default function IdeasBoard({ pillars, ai, first, videos }: { pillars: string[]; ai: boolean; first: boolean; videos: { id: string; name: string }[] }) {
  const router = useRouter();
  const [ideas, setIdeas] = useState<Idea[] | null>(null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [pillar, setPillar] = useState("");
  const [mineOpen, setMineOpen] = useState(false);
  const [mineText, setMineText] = useState("");
  const [mineVideo, setMineVideo] = useState("");
  const [addTitle, setAddTitle] = useState("");

  const load = async () => setIdeas((await api<{ ideas: Idea[] }>("/api/ideas")).ideas);
  useEffect(() => { void load(); }, []);
  usePipDone((r) => { if (r.intent === "ideas") void load(); });

  async function generate() {
    setBusy("gen"); setErr("");
    try { await api("/api/ideas", { body: { action: "generate" } }); await load(); } catch (e) { setErr((e as Error).message); }
    setBusy("");
  }
  useEffect(() => {
    if (first && ideas && ideas.length === 0 && busy === "") void generate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [first, ideas]);

  async function turn(idea: Idea, kind: string) {
    if (kind === "video") {
      setBusy(idea.id); setErr("");
      try { const { id } = await api<{ id: string }>("/api/drafts", { body: { kind: "script", ideaId: idea.id } }); router.push(`/create/${id}`); } catch (e) { setErr((e as Error).message); setBusy(""); }
      return;
    }
    setBusy(idea.id); setErr("");
    try { const { id } = await api<{ id: string }>("/api/drafts", { body: { kind, ideaId: idea.id } }); router.push(`/create/${id}`); } catch (e) { setErr((e as Error).message); setBusy(""); }
  }

  async function dismiss(id: string) {
    await api(`/api/ideas/${id}`, { method: "PATCH", body: { status: "dismissed" } });
    setIdeas((xs) => xs?.filter((x) => x.id !== id) ?? null);
  }

  async function mine() {
    setBusy("mine"); setErr("");
    try { await api("/api/ideas", { body: { action: "mine", text: mineText, projectId: mineVideo || undefined } }); setMineOpen(false); setMineText(""); await load(); } catch (e) { setErr((e as Error).message); }
    setBusy("");
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!addTitle.trim()) return;
    await api("/api/ideas", { body: { action: "add", title: addTitle, pillar: pillar || pillars[0] } });
    setAddTitle("");
    await load();
  }

  const shown = (ideas ?? []).filter((i) => !pillar || i.pillar === pillar);

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center gap-2">
        <button data-pip="new-ideas" className="btn btn-accent" onClick={generate} disabled={busy === "gen"}>{busy === "gen" ? "Thinking up ideas…" : ideas?.length ? "More ideas" : "Get this week's ideas"}</button>
        <button className="btn btn-ghost" onClick={() => setMineOpen((x) => !x)}>Ideas from my old posts or videos</button>
        <span className="text-xs text-muted">{ai ? "Written from your brand profile and what worked before." : "Ideas come from your opinions, wins and topics in My brand."}</span>
      </div>

      {mineOpen && (
        <div className="card mb-6 grid gap-3 p-5">
          <p className="text-sm text-muted">Turn a long podcast, talk or video into many ideas. Paste a transcript, or pick a video you uploaded.</p>
          {videos.length > 0 && (
            <select className="field" value={mineVideo} onChange={(e) => setMineVideo(e.target.value)}>
              <option value="">Paste a transcript instead</option>
              {videos.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
            </select>
          )}
          {!mineVideo && <textarea className="field min-h-32" placeholder="Paste a transcript…" value={mineText} onChange={(e) => setMineText(e.target.value)} />}
          <div><button className="btn" disabled={busy === "mine" || (!mineVideo && mineText.length < 200)} onClick={mine}>{busy === "mine" ? "Mining…" : "Find ideas"}</button></div>
          {!ai && <p className="text-xs text-muted">Pulling ideas out of a long video needs AI writing, which isn't switched on for this site yet.</p>}
        </div>
      )}

      {err && <p className="note warn mb-4" role="alert">{err}</p>}

      {pillars.length > 0 && (
        <div className="no-scrollbar -mx-4 mb-5 flex gap-2 overflow-x-auto px-4">
          <button className={`chip ${!pillar ? "chip-on" : ""}`} onClick={() => setPillar("")}>All</button>
          {[...new Set(pillars)].map((p) => <button key={p} className={`chip ${pillar === p ? "chip-on" : ""}`} onClick={() => setPillar(p)}>{p}</button>)}
        </div>
      )}

      {ideas === null ? <p className="text-muted">Loading…</p> : shown.length === 0 ? (
        <div className="note">No ideas yet this week. {pillars.length ? "Hit “Get this week's ideas”." : "Add your topics in your brand profile first."}</div>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {shown.map((i) => (
            <li key={i.id} className="card fadeup flex flex-col p-5">
              <div className="mb-3 flex flex-wrap gap-1.5">
                <span className="chip chip-on">{IDEA_TYPES[i.type] ?? i.type}</span>
                {i.pillar && <span className="chip">{i.pillar}</span>}
                <span className="chip">{SOURCE[i.source] ?? i.source}</span>
                {i.status === "used" && <span className="chip">Used</span>}
              </div>
              <h3 className="text-lg font-semibold leading-snug">{i.hook || i.title}</h3>
              {i.angle && <p className="mt-2 text-sm text-muted">{i.angle}</p>}
              <div className="mt-auto pt-4">
                <p className="tag mb-2">Turn into…</p>
                <div className="flex flex-wrap gap-1.5">
                  {TURN.map((k) => (
                    <button key={k} disabled={busy === i.id} onClick={() => turn(i, k)}
                      className={`btn btn-sm ${k === i.format ? "" : "btn-ghost"}`}>{k === "video" ? "Video script" : FORMATS[k]}</button>
                  ))}
                  <button className="btn btn-sm btn-ghost ml-auto" onClick={() => dismiss(i.id)} aria-label="Dismiss idea">Not for me</button>
                </div>
                {busy === i.id && <p className="mt-2 text-xs text-muted" role="status">Writing…</p>}
              </div>
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={add} className="mt-8 flex gap-2">
        <input className="field" placeholder="Got your own idea? Write it here" value={addTitle} onChange={(e) => setAddTitle(e.target.value)} />
        <button className="btn btn-ghost" disabled={!addTitle.trim()}>Add</button>
      </form>
    </div>
  );
}
