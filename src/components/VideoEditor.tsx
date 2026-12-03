"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/client";
import { Icon } from "./ui";
import { QuickAsk, setPipClip, usePipDone } from "./pip/AskPip";
import TranscriptEditor from "./TranscriptEditor";
import ReviewShare from "./ReviewShare";
import ReelPost from "./ReelPost";

type Clip = { id: string; idx: number; file: string; hook: string | null; title: string | null; why: string | null; seconds: number | null; score?: { score: number; good: string[]; fix: string[] } };
type Project = { id: string; name: string; status: string; stage: string | null; error: string | null; aspect: string; formats: Record<string, string>; editType: string; keep: boolean; createdAt: string; draftId: string | null };
type Live = { stage: string; stages: string[]; state: string } | null;
type Edit = { state: string; message?: string; replies?: string[]; updated?: number };
const CHIPS = ["faster", "add punch-in zooms", "clean up the audio", "film look", "karaoke captions", "bigger captions", "no music", "cut the first 2 seconds", "hide the lower third", "undo"];
// footage edits (promo, launch, recap, day in the life) are cut to music: different knobs
const FOOTAGE_CHIPS = ["faster", "dissolve transitions", "hype music", "no music", "no sound effects", "undo"];
const FOOTAGE = ["promo", "launch", "montage", "travel"];

export default function VideoEditor({ id, clip: openClip }: { id: string; clip?: number }) {
  const router = useRouter();
  const [p, setP] = useState<Project | null>(null);
  const [live, setLive] = useState<Live>(null);
  const [clips, setClips] = useState<Clip[]>([]);
  const [edits, setEdits] = useState<Record<string, Edit>>({});
  const [sel, setSel] = useState(0);
  const [aspect, setAspect] = useState("");
  const [err, setErr] = useState("");
  const [bust, setBust] = useState(0);
  const picked = useRef(false);
  const player = useRef<HTMLVideoElement>(null);

  const load = useCallback(async () => {
    const j = await api<{ project: Project; live: Live; clips: Clip[]; edits: Record<string, Edit> }>(`/api/projects/${id}`);
    setP(j.project); setLive(j.live); setClips(j.clips);
    // opened from "Find a moment": start on that clip
    const asked = openClip ? j.clips.findIndex((c) => c.idx + 1 === openClip) : -1;
    if (!picked.current && asked >= 0) { picked.current = true; setSel(asked); }
    // first time the clips arrive: start on the one with the strongest hook
    if (!picked.current && j.clips.length > 1 && j.clips.every((c) => c.score)) {
      picked.current = true;
      const best = j.clips.reduce((b, c, i) => ((c.score?.score ?? 0) > (j.clips[b].score?.score ?? 0) ? i : b), 0);
      setSel(best);
    }
    setEdits((prev) => {
      for (const [f, e] of Object.entries(j.edits)) if (prev[f]?.state === "running" && e.state !== "running") setBust(Date.now());
      return j.edits;
    });
    return j;
  }, [id, openClip]);

  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try {
        const j = await load();
        const busy = ["queued", "running"].includes(j.project.status) || Object.values(j.project.formats).some((s) => s === "running" || s === "waiting") || Object.values(j.edits).some((e) => e.state === "running");
        t = setTimeout(tick, busy ? 2000 : 15000);
      } catch (e) { setErr((e as Error).message); }
    };
    void tick();
    return () => clearTimeout(t);
  }, [load]);

  usePipDone((r) => { if (r.intent === "video_edit") void load(); });
  useEffect(() => { setPipClip(clips[sel] ? clips[sel].idx + 1 : undefined); return () => setPipClip(undefined); }, [clips, sel]);
  if (!p) return <p className="text-muted">Loading…</p>;
  const view = aspect || p.aspect;
  const clip = clips[sel];
  const edit = clip ? edits[clip.file] : undefined;
  const allFormats = [p.aspect, ...Object.keys(p.formats)];
  const ready = (a: string) => a === p.aspect || p.formats[a] === "done";
  const src = (a: string, download = false) => clip ? `/api/files/${id}/${clip.file}?aspect=${encodeURIComponent(a)}${download ? "&download" : ""}&v=${bust}` : "";

  async function retry() {
    setErr("");
    try { await api(`/api/projects/${id}/start`, { method: "POST" }); await load(); } catch (e) { setErr((e as Error).message); }
  }
  async function remove() {
    if (!confirm("Delete this video and all its files? This can't be undone.")) return;
    try { await api(`/api/projects/${id}`, { method: "DELETE" }); router.push("/videos"); } catch (e) { setErr((e as Error).message); }
  }
  async function toPost(kind: "linkedin" | "quote") {
    setErr("");
    try {
      if (kind === "quote") {
        const { lines } = await api<{ lines: string[] }>("/api/quotes", { body: { projectId: id } });
        if (!lines.length) throw new Error("No quotable line found in the transcript.");
        const { id: did } = await api<{ id: string }>("/api/drafts", { body: { kind: "quote", quote: { text: lines[0] }, projectId: id } });
        router.push(`/create/${did}`);
      } else {
        const { id: did } = await api<{ id: string }>("/api/drafts", { body: { kind: "linkedin", projectId: id, idea: { title: clip?.hook || p!.name, hook: clip?.hook || p!.name, angle: `A post to go with my video: ${clip?.why ?? ""}`, type: "lesson", pillar: "" } } });
        router.push(`/create/${did}`);
      }
    } catch (e) { setErr((e as Error).message); }
  }

  const stages = live?.stages ?? ["Preparing video", "Transcribing speech", "Finding the best moments", "Editing clips", "Finishing up"];
  const at = Math.max(0, stages.indexOf(live?.stage ?? p.stage ?? ""));

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Link href="/videos" className="text-sm text-muted hover:text-text">← All videos</Link>
        <div className="flex items-center gap-3 text-sm">
          <label className="flex items-center gap-2 text-muted" title="Source videos are deleted after 30 days unless kept">
            <input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={p.keep} onChange={async (e) => { await api(`/api/projects/${id}`, { method: "PATCH", body: { keep: e.target.checked } }); await load(); }} />
            Keep source after 30 days
          </label>
          <button className="text-muted hover:text-danger" onClick={remove}>Delete</button>
        </div>
      </div>
      <h1 className="display mb-6 text-4xl sm:text-5xl">{p.name}</h1>
      {err && <p className="note warn mb-4" role="alert">{err}</p>}

      {(p.status === "queued" || p.status === "running") && (
        <div className="card p-6" role="status" aria-live="polite">
          <p className="mb-4 font-semibold">Editing your video. You can leave this page; it keeps going.</p>
          <ol className="grid gap-2">
            {stages.map((s, i) => (
              <li key={s} className={`flex items-center gap-3 text-sm ${i < at ? "text-muted" : i === at ? "text-text" : "text-muted/60"}`}>
                <span className={`grid h-5 w-5 place-items-center rounded-full border ${i < at ? "border-accent bg-accent text-[var(--on-accent)]" : i === at ? "border-accent" : "border-line"}`}>{i < at ? <Icon name="check" className="h-3 w-3" /> : i === at ? <span className="rec !bg-accent" /> : null}</span>{s}
              </li>
            ))}
          </ol>
          <p className="mt-4 text-xs text-muted">Transcription runs on this machine; a 1-minute take usually takes a few minutes on CPU.</p>
        </div>
      )}
      {p.status === "failed" && (
        <div className="note warn">
          <p className="font-semibold text-text">The edit stopped at “{p.stage}”.</p>
          <p className="mt-1">{p.error}</p>
          <button className="btn btn-sm mt-3" onClick={retry}>Try again</button>
        </div>
      )}
      {p.status === "waiting_upload" && <p className="note">This video never finished uploading. <Link className="underline" href="/studio">Record or upload again</Link>.</p>}

      {p.status === "done" && clip && (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="grid content-start gap-3">
            {clips.length > 1 && (
              <div className="no-scrollbar flex gap-1.5 overflow-x-auto">
                {clips.map((c, i) => {
                  const best = clips.length > 1 && c.score && c.score.score === Math.max(...clips.map((x) => x.score?.score ?? 0));
                  return <button key={c.id} className={`chip ${i === sel ? "chip-on" : ""}`} onClick={() => setSel(i)}>Clip {i + 1}{c.seconds ? ` · ${Math.round(c.seconds)}s` : ""}{c.score?.score ? ` · ${c.score.score}` : ""}{best ? " · best hook" : ""}</button>;
                })}
              </div>
            )}
            <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Format" data-pip="formats">
              {allFormats.map((a) => (
                <button key={a} role="tab" aria-selected={view === a} disabled={!ready(a)} onClick={() => setAspect(a)} className={`chip ${view === a ? "chip-on" : ""}`}>
                  {a}{!ready(a) && ` · ${p.formats[a] === "failed" ? "failed" : "rendering…"}`}
                </button>
              ))}
            </div>
            <div className="grid place-items-center rounded-2xl border border-line bg-black p-2">
              {edit?.state === "running" ? <p className="py-32 text-muted" role="status">{edit.message?.startsWith("transcript:") ? "Applying your transcript edits…" : `Applying “${edit.message}”…`}</p>
                : <video ref={player} key={src(view)} src={src(view)} controls playsInline className="max-h-[70vh] w-auto max-w-full rounded-lg" />}
            </div>
            {p.status === "done" && edit?.state !== "running" && <ReelPost projectId={id} clip={clip.idx + 1} />}
            {clip.hook && <p className="text-sm"><span className="text-muted">Hook:</span> {clip.hook}</p>}
            {clip.score && clip.score.score > 0 && <HookScoreCard s={clip.score} />}
            {clip.why && <p className="text-xs text-muted">{clip.why}</p>}
            {!FOOTAGE.includes(p.editType) && <TranscriptEditor id={id} clip={clip.idx + 1} busy={edit?.state === "running"} onApplied={() => void load()} />}
          </div>

          <div className="grid content-start gap-3">
            <div className="card grid gap-3 p-4" data-pip="video-edits">
              <p className="tag">Change this video</p>
              <QuickAsk chips={FOOTAGE.includes(p.editType) ? FOOTAGE_CHIPS : CHIPS}
                hint={FOOTAGE.includes(p.editType) ? "Or tell Pip: “hype music, change the title to Big Summer Sale”" : "Or tell Pip: “snappier, bigger captions, hook: Hire slow”"} />
              {edit?.replies && <ul className="grid gap-1 text-sm text-muted" role="status">{edit.replies.map((r, i) => <li key={i}>— {r}</li>)}</ul>}
              <p className="text-xs text-muted">Edits apply to every format of this clip.</p>
            </div>
            <Covers id={id} clip={clip.idx + 1} hook={clip.hook ?? p.name} view={view} bust={bust} />
            <ReviewShare id={id} onJump={(idx, t) => {
              const k = clips.findIndex((c) => c.idx === idx);
              if (k >= 0 && k !== sel) setSel(k);
              setTimeout(() => { if (player.current) { player.current.currentTime = t; player.current.scrollIntoView({ block: "center", behavior: "smooth" }); } }, k !== sel ? 400 : 0);
            }} />
            <div className="card grid gap-2 p-4" data-pip="download">
              <p className="tag">Download</p>
              {allFormats.map((a) => (
                <a key={a} className={`btn btn-ghost justify-between ${ready(a) ? "" : "pointer-events-none opacity-40"}`} href={ready(a) ? src(a, true) : undefined}>
                  <span className="font-mono">{a}</span><Icon name="download" />
                </a>
              ))}
            </div>
            <div className="card grid gap-2 p-4">
              <p className="tag">Make more from it</p>
              <button className="btn btn-ghost" onClick={() => toPost("linkedin")}>Write a post to go with it</button>
              <button className="btn btn-ghost" onClick={() => toPost("quote")}>Quote card from the best line</button>
              <Link className="btn btn-ghost" href="/ideas">Mine it for more ideas</Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const COVER_ASPECTS = [["9:16", "Reels"], ["4:5", "Feed"], ["16:9", "YouTube"]] as const;

/** Cover / thumbnail: a clean frame with the hook in your brand style. Title is editable. */
function Covers({ id, clip, hook, view, bust }: { id: string; clip: number; hook: string; view: string; bust: number }) {
  const [aspect, setAspect] = useState(COVER_ASPECTS.some(([a]) => a === view) ? view : "9:16");
  const [title, setTitle] = useState(hook);
  const [shown, setShown] = useState(hook);
  const [loading, setLoading] = useState(true);
  useEffect(() => { setTitle(hook); setShown(hook); }, [hook]);
  const url = (download = false) => `/api/projects/${id}/cover?clip=${clip}&aspect=${encodeURIComponent(aspect)}&title=${encodeURIComponent(shown)}&v=${bust}${download ? "&download" : ""}`;
  return (
    <div className="card grid gap-3 p-4" data-pip="covers">
      <p className="tag">Cover &amp; thumbnail</p>
      <div className="flex flex-wrap gap-1.5">
        {COVER_ASPECTS.map(([a, l]) => <button key={a} className={`chip ${aspect === a ? "chip-on" : "hover:text-text"}`} onClick={() => { setAspect(a); setLoading(true); }}>{l}</button>)}
      </div>
      <div className="relative overflow-hidden rounded-xl border border-line bg-black" style={{ aspectRatio: aspect.replace(":", " / ") }}>
        {loading && <span className="absolute inset-0 grid place-items-center text-xs text-muted" role="status">Rendering cover…</span>}
        <img key={url()} src={url()} alt={`Cover: ${shown}`} className="h-full w-full object-cover" onLoad={() => setLoading(false)} onError={() => setLoading(false)} />
      </div>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setShown(title); setLoading(true); }}>
        <input className="field !py-2 text-sm" value={title} maxLength={70} onChange={(e) => setTitle(e.target.value)} aria-label="Cover title" />
        <button className="btn btn-ghost btn-sm" disabled={title === shown}>Update</button>
      </form>
      <a className="btn btn-ghost" href={url(true)}><Icon name="download" />Download cover</a>
    </div>
  );
}

/** The opening of this clip, judged by rules (not a prediction of views), with what to fix. */
function HookScoreCard({ s }: { s: { score: number; good: string[]; fix: string[] } }) {
  const tone = s.score >= 75 ? "text-accent" : s.score >= 55 ? "text-[var(--accent-2)]" : "text-muted";
  return (
    <div className="card flex gap-4 p-4" data-pip="hook-score">
      <div className="grid w-16 flex-none place-items-center">
        <span className={`display text-4xl leading-none ${tone}`}>{s.score}</span>
        <span className="mt-1 text-[.65rem] uppercase tracking-wider text-muted">hook</span>
      </div>
      <div className="min-w-0 text-sm">
        {s.good.length > 0 && <p><span className="text-muted">Working:</span> {s.good.join(", ")}.</p>}
        {s.fix.length > 0 && <p className="mt-1"><span className="text-muted">Try:</span> {s.fix.join("; ")}.</p>}
        <p className="mt-1.5 text-xs text-muted">Scores the first line against short-form rules. It doesn&apos;t predict views.</p>
      </div>
    </div>
  );
}
