"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/client";
import { usePipDone } from "./pip/AskPip";
import { IDEA_TYPES } from "@/lib/brain";
import { Icon } from "./ui";

type Idea = { id: string; title: string; hook: string; angle: string; pillar: string; type: string; format: string; source: string; status: string; createdAt: string };

// What an idea can become. Short video goes straight to the video editor with the prompt filled in.
type Make = "video" | "text" | "carousel" | "image";
const MAKE: { id: Make; label: string; icon: string }[] = [
  { id: "video", label: "Short video", icon: "video" },
  { id: "text", label: "Text post", icon: "script" },
  { id: "carousel", label: "Carousel", icon: "layers" },
  { id: "image", label: "Image post", icon: "image" },
];
const TEXT_KINDS: [string, string][] = [["linkedin", "LinkedIn"], ["x", "X"], ["thread", "X thread"], ["instagram", "Instagram"]];
const pickFor = (format: string): Make => (format === "video" ? "video" : format === "carousel" ? "carousel" : format === "quote" ? "image" : "text");
const isToday = (iso: string) => new Date(iso).toDateString() === new Date().toDateString();

/** The prompt the video editor starts with, so the user can just tap Edit. */
function reelBrief(i: { hook: string; title: string }) {
  const about = (i.hook || i.title).replace(/\s+/g, " ").trim().replace(/[.!?]*$/, "");
  return `A short reel: ${about}. Cut the pauses and mistakes, add bold captions, keep it fast and punchy.`.slice(0, 500);
}

export default function IdeasBoard({ ai, first, videos }: { ai: boolean; first: boolean; videos: { id: string; name: string }[] }) {
  const router = useRouter();
  const [ideas, setIdeas] = useState<Idea[] | null>(null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [mineOpen, setMineOpen] = useState(false);
  const [mineText, setMineText] = useState("");
  const [mineVideo, setMineVideo] = useState("");
  const [own, setOwn] = useState("");
  const [fresh, setFresh] = useState("");
  const daily = useRef(false);

  const load = async () => { const xs = (await api<{ ideas: Idea[] }>("/api/ideas")).ideas; setIdeas(xs); return xs; };
  usePipDone((r) => { if (r.intent === "ideas") void load(); });

  async function generate(kind: "more" | "daily" | "first") {
    setBusy(kind === "more" ? "gen" : "daily"); setErr("");
    // the automatic daily set fails quietly (the empty state already says what to do); a tap shows why
    try { await api("/api/ideas", { body: { action: "generate", ...(kind === "daily" ? { daily: true } : {}) } }); await load(); } catch (e) { if (kind !== "daily") setErr((e as Error).message); }
    setBusy("");
  }
  // fresh ideas every day: the first visit of the day asks Pip for a small new set
  useEffect(() => {
    void (async () => {
      const xs = await load().catch(() => [] as Idea[]);
      if (daily.current) return;
      daily.current = true;
      if (first && xs.length === 0) return void generate("first");
      if (!xs.some((x) => x.source !== "manual" && isToday(x.createdAt))) void generate("daily");
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function make(idea: Idea, kind: string) {
    setBusy(`${idea.id}:${kind}`); setErr("");
    try {
      if (kind === "video") {
        // the script goes on the teleprompter; the idea becomes the edit prompt, ready to send
        const { id } = await api<{ id: string }>("/api/drafts", { body: { kind: "script", ideaId: idea.id } });
        router.push(`/studio?draft=${id}&upload=1&brief=${encodeURIComponent(reelBrief(idea))}`);
        return;
      }
      const { id } = await api<{ id: string }>("/api/drafts", { body: { kind, ideaId: idea.id } });
      router.push(`/create/${id}`);
    } catch (e) { setErr((e as Error).message); setBusy(""); }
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

  async function addOwn(e: React.FormEvent) {
    e.preventDefault();
    const title = own.trim();
    if (!title) return;
    setBusy("own"); setErr("");
    try {
      const { ideas: added } = await api<{ ideas: Idea[] }>("/api/ideas", { body: { action: "add", title } });
      setOwn("");
      setFresh(added[0]?.id ?? "");
      await load();
    } catch (e2) { setErr((e2 as Error).message); }
    setBusy("");
  }

  const all = ideas ?? [];
  const today = all.filter((i) => isToday(i.createdAt));
  const earlier = all.filter((i) => !isToday(i.createdAt));
  const card = (i: Idea) => <IdeaCard key={i.id} i={i} busy={busy} fresh={fresh === i.id} make={make} dismiss={dismiss} />;
  const thinking = busy === "gen" || busy === "daily";

  return (
    <div className="grid gap-6">
      <form onSubmit={addOwn} className="card grid gap-2 p-4" data-pip="own-idea">
        <label htmlFor="own-idea" className="text-sm font-semibold">Got your own idea?</label>
        <div className="flex gap-2">
          <input id="own-idea" className="field" placeholder="e.g. Why I stopped doing cold calls" value={own} onChange={(e) => setOwn(e.target.value)} enterKeyHint="go" />
          <button className="btn btn-accent shrink-0" disabled={!own.trim() || busy === "own"}>{busy === "own" ? "Adding…" : "Use it"}</button>
        </div>
      </form>

      {err && <p className="note warn" role="alert">{err}</p>}

      <section className="grid gap-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">Today&apos;s ideas</h2>
          <button data-pip="new-ideas" className="btn btn-ghost btn-sm" onClick={() => generate("more")} disabled={thinking}>{busy === "gen" ? "Thinking…" : "More ideas"}</button>
        </div>
        {busy === "daily" && <p className="text-sm text-muted" role="status">Pip is picking today&apos;s ideas…</p>}
        {ideas === null ? <p className="text-muted">Loading…</p>
          : today.length === 0 ? (!thinking && <p className="note">No new ideas yet today. Tap “More ideas”{ai ? "" : ", or add topics, opinions and wins in My brand so Pip has more to work with"}.</p>)
          : <ul className="grid gap-3 md:grid-cols-2">{today.map(card)}</ul>}
      </section>

      {earlier.length > 0 && (
        <details className="group">
          <summary className="cursor-pointer list-none text-sm font-semibold text-muted hover:text-text">
            <span className="inline-flex items-center gap-1.5"><Icon name="arrow" className="h-3.5 w-3.5 transition group-open:rotate-90" />Earlier this week ({earlier.length})</span>
          </summary>
          <ul className="mt-3 grid gap-3 md:grid-cols-2">{earlier.map(card)}</ul>
        </details>
      )}

      <div>
        <button className="text-sm text-muted underline hover:text-text" onClick={() => setMineOpen((x) => !x)}>Find ideas in my old posts or videos</button>
        {mineOpen && (
          <div className="card mt-3 grid gap-3 p-5">
            <p className="text-sm text-muted">Turn a long podcast, talk or video into many ideas. Paste a transcript, or pick a video you uploaded.</p>
            {videos.length > 0 && (
              <select className="field" value={mineVideo} onChange={(e) => setMineVideo(e.target.value)}>
                <option value="">Paste a transcript instead</option>
                {videos.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
              </select>
            )}
            {!mineVideo && <textarea className="field min-h-32" placeholder="Paste a transcript…" value={mineText} onChange={(e) => setMineText(e.target.value)} />}
            <div><button className="btn" disabled={busy === "mine" || (!mineVideo && mineText.length < 200)} onClick={mine}>{busy === "mine" ? "Mining…" : "Find ideas"}</button></div>
            {!ai && <p className="text-xs text-muted">Pulling ideas out of a long video needs AI writing, which isn&apos;t switched on for this site yet.</p>}
          </div>
        )}
      </div>
    </div>
  );
}

function IdeaCard({ i, busy, fresh, make, dismiss }: { i: Idea; busy: string; fresh: boolean; make: (i: Idea, kind: string) => void; dismiss: (id: string) => void }) {
  const [text, setText] = useState(false);
  const pick = pickFor(i.format);
  const working = busy.startsWith(`${i.id}:`);
  const go = (m: Make) => (m === "text" ? setText((x) => !x) : make(i, m === "image" ? "quote" : m));
  return (
    <li className={`card fadeup flex flex-col p-4 ${fresh ? "ring-2 ring-accent" : ""}`}>
      <div className="mb-2 flex flex-wrap gap-1.5">
        {i.source === "manual" ? <span className="chip chip-on">Your idea</span> : <span className="chip">{IDEA_TYPES[i.type] ?? i.type}</span>}
        {i.status === "used" && <span className="chip">Used</span>}
      </div>
      <h3 className="text-base font-semibold leading-snug">{i.hook || i.title}</h3>
      {i.angle && i.source !== "manual" && <p className="mt-1.5 text-sm text-muted">{i.angle}</p>}
      <div className="mt-auto pt-4">
        <p className="tag mb-2">{fresh ? "What should Pip make from it?" : "Make it into"}</p>
        <div className="grid grid-cols-2 gap-2">
          {MAKE.map((m) => (
            <button key={m.id} disabled={working} onClick={() => go(m.id)} aria-expanded={m.id === "text" ? text : undefined}
              className={`btn btn-sm justify-start ${m.id === "video" ? "btn-accent" : "btn-ghost"} ${m.id === "text" && text ? "ring-1 ring-accent" : ""}`}>
              <Icon name={m.icon} className="h-4 w-4" />{m.label}
            </button>
          ))}
        </div>
        {text && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {TEXT_KINDS.map(([k, l]) => <button key={k} disabled={working} className="chip !py-1.5 hover:text-text" onClick={() => make(i, k)}>{l}</button>)}
          </div>
        )}
        <div className="mt-2 flex items-center justify-between gap-2">
          <span className="text-xs text-muted" role="status">{working ? (busy.endsWith(":video") ? "Writing your script…" : "Writing…") : i.source !== "manual" ? `Works best as: ${MAKE.find((m) => m.id === pick)?.label}` : ""}</span>
          <button className="text-xs text-muted hover:text-text" onClick={() => dismiss(i.id)} aria-label="Dismiss idea">Not for me</button>
        </div>
      </div>
    </li>
  );
}
