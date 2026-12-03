"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { clock } from "@/lib/moments";

type Clip = { idx: number; file: string; hook: string | null; seconds: number | null };
type Comment = { id: string; clipIdx: number; atSec: number; name: string; body: string; done: boolean };

/** What someone sees when they open a review link: the video, and notes pinned to moments in it. */
export default function ReviewRoom({ token, id, name, aspect, clips }: { token: string; id: string; name: string; aspect: string; clips: Clip[] }) {
  const [sel, setSel] = useState(0);
  const [comments, setComments] = useState<Comment[]>([]);
  const [who, setWho] = useState("");
  const [text, setText] = useState("");
  const [at, setAt] = useState(0);
  const [msg, setMsg] = useState("");
  const video = useRef<HTMLVideoElement>(null);
  const clip = clips[sel];

  const load = useCallback(async () => {
    const r = await fetch(`/api/review/${token}`, { cache: "no-store" });
    if (r.ok) setComments((await r.json()).comments);
  }, [token]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { try { setWho(localStorage.getItem("presence.reviewer") ?? ""); } catch { /* private window */ } }, []);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!text.trim()) return;
    setMsg("");
    const r = await fetch(`/api/review/${token}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clip: clip.idx, at, name: who, body: text }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setMsg(j.error ?? "Couldn't save that comment."); return; }
    try { localStorage.setItem("presence.reviewer", who); } catch { /* private window */ }
    setText(""); setMsg("Comment added.");
    setComments((c) => [...c, j.comment]);
  }
  const jump = (c: Comment) => {
    const k = clips.findIndex((x) => x.idx === c.clipIdx);
    if (k >= 0 && k !== sel) setSel(k);
    setTimeout(() => { if (video.current) { video.current.currentTime = c.atSec; void video.current.play().catch(() => {}); } }, k !== sel ? 300 : 0);
  };
  const mine = comments.filter((c) => c.clipIdx === clip.idx).sort((a, b) => a.atSec - b.atSec);

  return (
    <div>
      <h1 className="display mb-1 text-3xl sm:text-4xl">{name}</h1>
      <p className="mb-5 text-sm text-muted">Pause where something should change and leave a note. It's pinned to that moment.</p>
      {clips.length > 1 && (
        <div className="no-scrollbar mb-3 flex gap-1.5 overflow-x-auto">
          {clips.map((c, i) => <button key={c.idx} className={`chip ${i === sel ? "chip-on" : ""}`} onClick={() => setSel(i)}>Clip {i + 1}{c.seconds ? ` · ${Math.round(c.seconds)}s` : ""}</button>)}
        </div>
      )}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="grid place-items-center rounded-2xl border border-line bg-black p-2">
          <video ref={video} key={clip.file} src={`/api/files/${id}/${clip.file}?aspect=${encodeURIComponent(aspect)}&review=${token}`} controls playsInline
            onTimeUpdate={(e) => setAt(Math.round(e.currentTarget.currentTime * 10) / 10)} className="max-h-[70vh] w-auto max-w-full rounded-lg" />
        </div>
        <div className="grid content-start gap-3">
          <form onSubmit={send} className="card grid gap-2 p-4">
            <p className="tag">Note at {clock(at)}</p>
            <textarea className="field min-h-24 text-sm" value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} placeholder="e.g. Cut this pause, or the caption says the wrong word" aria-label="Your comment" />
            <input className="field !py-2 text-sm" value={who} maxLength={60} onChange={(e) => setWho(e.target.value)} placeholder="Your name (optional)" aria-label="Your name" />
            <button className="btn btn-accent" disabled={!text.trim()}>Add note at {clock(at)}</button>
            {msg && <p className="text-xs text-muted" role="status">{msg}</p>}
          </form>
          <div className="card grid gap-2 p-4">
            <p className="tag">{mine.length ? `${mine.length} note${mine.length > 1 ? "s" : ""} on this clip` : "No notes yet"}</p>
            {mine.map((c) => (
              <button key={c.id} onClick={() => jump(c)} className={`grid gap-0.5 rounded-xl border border-line p-3 text-left text-sm hover:border-accent ${c.done ? "opacity-50" : ""}`}>
                <span className="text-xs text-muted"><span className="font-mono text-text">{clock(c.atSec)}</span>{c.name ? ` · ${c.name}` : ""}{c.done ? " · fixed" : ""}</span>
                <span className="whitespace-pre-wrap">{c.body}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
