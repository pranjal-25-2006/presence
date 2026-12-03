"use client";
import { useCallback, useEffect, useState } from "react";
import { clock } from "@/lib/moments";
import { Icon } from "./ui";

type Comment = { id: string; clipIdx: number; atSec: number; name: string; body: string; done: boolean };

/** Owner's card on the video page: a link for a client or teammate to watch and leave timestamped notes. */
export default function ReviewShare({ id, onJump }: { id: string; onJump: (clipIdx: number, at: number) => void }) {
  const [token, setToken] = useState<string | null>(null);
  const [comments, setComments] = useState<Comment[]>([]);
  const [msg, setMsg] = useState("");
  const call = useCallback(async (method: string, body?: unknown) => {
    const r = await fetch(`/api/projects/${id}/review`, { method, cache: "no-store", ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error ?? "Something went wrong.");
    return j;
  }, [id]);
  const load = useCallback(async () => { try { const j = await call("GET"); setToken(j.token); setComments(j.comments); } catch { /* keep the card quiet */ } }, [call]);
  useEffect(() => { void load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, [load]);

  const url = token ? `${location.origin}/review/${token}` : "";
  async function on() {
    setMsg("");
    try {
      const j = await call("POST"); setToken(j.token);
      const link = `${location.origin}/review/${j.token}`;
      await navigator.clipboard?.writeText(link).then(() => setMsg("Link copied. Anyone with it can watch and comment."), () => {});
    } catch (e) { setMsg((e as Error).message); }
  }
  async function off() { if (!confirm("Turn the review link off? People who have it won't be able to open it.")) return; await call("DELETE"); setToken(null); setMsg("Link turned off."); }
  async function tick(c: Comment) { await call("PATCH", { comment: c.id, done: !c.done }); await load(); }
  const open = comments.filter((c) => !c.done).length;

  return (
    <div className="card grid gap-3 p-4" data-pip="review">
      <p className="tag">Share for review{comments.length ? ` · ${open} open` : ""}</p>
      {!token ? (
        <>
          <p className="text-sm text-muted">Send a link to a client or teammate. They watch and pin notes to moments, no account needed.</p>
          <button className="btn btn-ghost" onClick={on}><Icon name="share" />Make a review link</button>
        </>
      ) : (
        <>
          <div className="flex gap-2">
            <input className="field !py-2 font-mono text-xs" readOnly value={url} aria-label="Review link" onFocus={(e) => e.currentTarget.select()} />
            <button className="btn btn-ghost btn-sm" onClick={() => navigator.clipboard?.writeText(url).then(() => setMsg("Link copied."), () => {})}><Icon name="copy" /></button>
          </div>
          <button className="w-fit text-xs text-muted underline-offset-4 hover:text-text hover:underline" onClick={off}>Turn the link off</button>
        </>
      )}
      {msg && <p className="text-xs text-muted" role="status">{msg}</p>}
      {comments.length > 0 && (
        <ul className="grid gap-2">
          {comments.map((c) => (
            <li key={c.id} className={`flex gap-2 rounded-xl border border-line p-2.5 text-sm ${c.done ? "opacity-50" : ""}`}>
              <input type="checkbox" className="mt-1 h-4 w-4 flex-none accent-[var(--accent)]" checked={c.done} onChange={() => void tick(c)} aria-label="Mark as fixed" />
              <button className="min-w-0 flex-1 text-left" onClick={() => onJump(c.clipIdx, c.atSec)}>
                <span className="block text-xs text-muted"><span className="font-mono text-text">Clip {c.clipIdx + 1} · {clock(c.atSec)}</span>{c.name ? ` · ${c.name}` : ""}</span>
                <span className="block whitespace-pre-wrap break-words">{c.body}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
