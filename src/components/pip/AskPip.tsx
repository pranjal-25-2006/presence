"use client";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { startEditFromPrompt } from "@/lib/upload";
import { AttachButton, AttachChips, useAttach, useDrop } from "./Attach";

export type PipMood = "idle" | "thinking" | "happy" | "talk" | "wave";
type Result = { reply: string; mood: PipMood; intent: string; actions: ({ type: "navigate"; href: string } | { type: "refresh" } | { type: "brief"; text: string } | { type: "highlight"; target: string; text: string } | { type: "tour" })[] };
type Turn = { me: string; pip?: string; mood?: PipMood; files?: string[] };

/** Pip's face: a snapshot of the 3D model, gently floating. */
export function PipAvatar({ mood = "idle", size = 48, className = "" }: { mood?: PipMood; size?: number; className?: string }) {
  return (
    <span className={`pip-float relative inline-block flex-none ${className}`} style={{ width: size, height: size }} aria-hidden>
      <img src={`/pip/${mood}.png?v=4`} alt="" width={size} height={size} className="h-full w-full object-contain" draggable={false} />
    </span>
  );
}

/** Context from the URL: the draft or video the user is looking at. */
function contextFrom(path: string, extra: { clip?: number }) {
  const draft = path.match(/^\/create\/([\w-]{8,})/)?.[1];
  const project = path.match(/^\/videos\/([\w-]{8,})/)?.[1];
  return { path, ...(draft ? { draftId: draft } : {}), ...(project ? { projectId: project } : {}), ...extra };
}

// what the page knows that the URL doesn't (the clip being looked at)
const pageCtx: { clip?: number } = {};
export function setPipClip(n?: number) { pageCtx.clip = n; }

/** Opens the floating Pip and sends it a message (quick-action buttons use this). */
export function askPip(text = "") {
  window.dispatchEvent(new CustomEvent("pip:ask", { detail: text }));
}

/** Shortcut buttons that send to the floating Pip, plus the reminder that Pip takes anything. */
export function QuickAsk({ chips, hint }: { chips: string[]; hint?: string }) {
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap gap-1.5">
        {chips.map((c) => <button key={c} type="button" className="c-pill !h-8" onClick={() => askPip(c)}>{c}</button>)}
      </div>
      <button type="button" className="flex items-center gap-2 text-left text-xs text-muted hover:text-text" onClick={() => askPip()}>
        <PipAvatar size={22} />{hint ?? "Or ask Pip anything (bottom right, or Ctrl+K)"}
      </button>
    </div>
  );
}

export function announce(result: Result) {
  window.dispatchEvent(new CustomEvent("pip:done", { detail: result }));
}

/** Listen for Pip finishing something (pages reload their data). */
export function usePipDone(fn: (r: Result) => void) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    const h = (e: Event) => ref.current((e as CustomEvent<Result>).detail);
    window.addEventListener("pip:done", h);
    return () => window.removeEventListener("pip:done", h);
  }, []);
}

/**
 * The prompt box. Same assistant everywhere; the placeholder and suggestions change per page.
 * onBrief: pages that own a brief (the Studio) take the text instead of sending it anywhere.
 */
export default function AskPip({ placeholder = "Ask Pip to write, edit, schedule or make a video…", suggestions = [], clip, onBrief, compact = false, autoFocus = false, title, queued }: {
  placeholder?: string; suggestions?: string[]; clip?: number; onBrief?: (text: string) => void; compact?: boolean; autoFocus?: boolean; title?: string;
  queued?: { text: string; id: number } | null;
}) {
  const path = usePathname();
  const router = useRouter();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const input = useRef<HTMLTextAreaElement>(null);
  const att = useAttach();
  const drop = useDrop(att.add);
  const sent = useRef(0);
  useEffect(() => {
    if (queued && queued.text && queued.id !== sent.current) { sent.current = queued.id; void send(queued.text); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queued]);
  const say = (pip: string, mood: PipMood) => setTurns((t) => t.map((x, i) => (i === t.length - 1 ? { ...x, pip, mood } : x)));

  async function send(message: string) {
    const files = att.items.filter((a) => a.state === "ready");
    const m = message.trim() || (files.length ? (att.videos.length ? "Edit this video" : "What can you do with this?") : "");
    if (!m || busy || att.uploading) return;
    setText("");
    setBusy(true);
    setTurns((t) => [...t.slice(-2), { me: m, files: files.map((f) => f.name) }]);
    const ids = att.ids, videos = att.videos;
    att.clear();
    if (videos.length) {
      // videos become a new edit: template and details from the words, then straight to the editor
      try {
        say("Uploading your video…", "thinking");
        const { id, template } = await startEditFromPrompt(m, videos, (p, failing) => say(failing ? "Connection dropped, retrying… nothing is lost." : `Uploading ${Math.round(p * 100)}%…`, "thinking"));
        say(`Editing it as ${template.name}. Opening the editor…`, "happy");
        router.push(`/videos/${id}`);
      } catch (e) { say((e as Error).message, "thinking"); }
      setBusy(false);
      return;
    }
    try {
      const r = await fetch("/api/pip", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: m, attachments: ids, context: contextFrom(path, { ...pageCtx, ...(clip ? { clip } : {}) }) }) });
      const res = (await r.json()) as Result & { error?: string };
      if (!r.ok) throw new Error(res.error || "Pip couldn't do that.");
      setTurns((t) => t.map((x, i) => (i === t.length - 1 ? { ...x, pip: res.reply, mood: res.mood } : x)));
      for (const a of res.actions) {
        if (a.type === "brief") { if (onBrief) onBrief(a.text); else window.dispatchEvent(new CustomEvent("pip:brief", { detail: a.text })); }
        if (a.type === "navigate" && a.href.split("#")[0] !== path) router.push(a.href);
        if (a.type === "tour") setTimeout(() => window.dispatchEvent(new CustomEvent("pip:tour")), 300);
        if (a.type === "highlight") { const d = a; setTimeout(() => window.dispatchEvent(new CustomEvent("pip:highlight", { detail: { target: d.target, text: d.text } })), 200); }
      }
      if (res.actions.some((a) => a.type === "refresh")) { router.refresh(); announce(res); }
    } catch (e) {
      setTurns((t) => t.map((x, i) => (i === t.length - 1 ? { ...x, pip: (e as Error).message, mood: "thinking" } : x)));
    }
    setBusy(false);
    input.current?.focus();
  }

  const last = turns[turns.length - 1];
  const mood: PipMood = busy ? "thinking" : last?.mood ?? "idle";
  // Agent-editor layout: the conversation, quick actions, then one box with the text on top and a
  // toolbar underneath (Pip + what it's doing on the left, send on the right).
  return (
    <div className="grid gap-2.5">
      {title && !turns.length && <p className="px-1 text-sm font-semibold">{title}</p>}
      {turns.length > 0 && (
        <ol className={`grid gap-2.5 overflow-y-auto pr-1 text-sm ${compact ? "max-h-72" : "max-h-80"}`} aria-live="polite">
          {turns.map((t, i) => (
            <li key={i} className="grid gap-2">
              <span className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-surface-2 px-3.5 py-2 text-text">{t.me}{t.files?.length ? <span className="mt-1 block text-xs text-muted">📎 {t.files.join(", ")}</span> : null}</span>
              <span className="flex max-w-[95%] items-start gap-2">
                <PipAvatar mood={t.pip ? t.mood ?? "idle" : "thinking"} size={26} />
                {t.pip ? <span className="pt-0.5 leading-relaxed text-[#cfd0d8]">{t.pip}</span>
                  : <span className="flex gap-1 py-2" aria-label="Pip is working"><i className="pip-dot" /><i className="pip-dot" /><i className="pip-dot" /></span>}
              </span>
            </li>
          ))}
        </ol>
      )}
      {suggestions.length > 0 && (
        <div className="no-scrollbar -mx-0.5 flex gap-1.5 overflow-x-auto px-0.5 pb-0.5">
          {suggestions.map((s) => <button key={s} type="button" disabled={busy} className="c-pill !h-8 flex-none" onClick={() => void send(s)}>{s}</button>)}
        </div>
      )}
      <form className={`composer ${compact ? "!rounded-[20px] !p-2.5" : ""} ${drop.over ? "is-drop" : ""}`} {...drop.props} onSubmit={(e) => { e.preventDefault(); void send(text); }}
        onPaste={(e) => { if (e.clipboardData.files.length) { e.preventDefault(); att.add(e.clipboardData.files); } }}>
        {drop.over && <div className="composer-drop"><span>Drop to attach</span></div>}
        <AttachChips items={att.items} remove={att.remove} />
        <textarea ref={input} rows={compact ? 2 : 2} value={text} autoFocus={autoFocus} placeholder={placeholder} aria-label="Message Pip"
          onChange={(e) => { setText(e.target.value); e.target.style.height = "auto"; e.target.style.height = `${Math.min(180, e.target.scrollHeight)}px`; }}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(text); } }}
          className={compact ? "!min-h-[3.2rem] !text-[.95rem]" : "!min-h-[3.6rem]"} />
        <div className="composer-bar !pt-1">
          <AttachButton onFiles={att.add} disabled={busy} />
          <PipAvatar mood={mood} size={compact ? 30 : 34} />
          <span className="min-w-0 truncate text-xs text-muted">{busy ? "Pip is on it…" : att.uploading ? "Reading your file…" : compact ? "Enter to send" : "Attach videos, docs or images · Enter to send"}</span>
          <button className="askpip-send ml-auto !h-9 !w-9 !rounded-full" disabled={busy || att.uploading || (!text.trim() && !att.items.some((a) => a.state === "ready"))} aria-label="Send to Pip">
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 19V5m-6 6 6-6 6 6" /></svg>
          </button>
        </div>
      </form>
    </div>
  );
}
