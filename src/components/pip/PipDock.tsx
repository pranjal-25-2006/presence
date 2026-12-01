"use client";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import AskPip, { PipAvatar } from "./AskPip";

// what people usually need on each page: an action, and a "show me how"
const HINTS: [RegExp, string, string[]][] = [
  [/^\/create\/./, "Change this draft, or ask how to do something…", ["make it shorter", "approve", "schedule it for tomorrow 9am", "how do I export the PDF?"]],
  [/^\/create/, "Ask Pip to write something…", ["a LinkedIn post about my week", "a carousel: 5 hiring mistakes", "how do I approve a draft?"]],
  [/^\/videos\/./, "Tell Pip how to change this video…", ["faster", "no music", "how do I fix a caption?", "where is the download?"]],
  [/^\/studio/, "Describe a video, or drop one in…", ["how do I record with the teleprompter?", "which template for a podcast?"]],
  [/^\/calendar/, "Plan your week…", ["post 3 times a week", "fill my week", "how do I post automatically?"]],
  [/^\/ideas/, "Ideas about anything…", ["give me ideas about hiring", "5 contrarian takes", "ideas from this file"]],
  [/^\/brain/, "Tell Pip about you, or change your style…", ["make my brand colour blue", "how do I connect Instagram?", "I also talk about remote teams"]],
  [/^\/settings/, "Ask about your plan or data…", ["how do I export my data?", "what's in my plan?"]],
];

/** Pip, floating in the corner of every app page. Ctrl/⌘ + K opens it. */
export default function PipDock() {
  const path = usePathname();
  const hidden = path.startsWith("/pip") || path === "/home";
  // on a phone the video page's own box is the prompt, and the floating button would sit on its Edit button
  const offPhone = path === "/studio" || path.startsWith("/videos/"); // keeps the Edit and Approve buttons clear on a phone
  const [open, setOpen] = useState(false);
  const [queued, setQueued] = useState<{ text: string; id: number } | null>(null);
  useEffect(() => {
    const on = (e: Event) => { const text = (e as CustomEvent<string>).detail; setOpen(true); if (text) setQueued({ text, id: Date.now() }); };
    // when Pip points at something on the page, get out of the way
    const away = () => setOpen(false);
    window.addEventListener("pip:ask", on);
    window.addEventListener("pip:highlight", away);
    return () => { window.removeEventListener("pip:ask", on); window.removeEventListener("pip:highlight", away); };
  }, []);
  const panel = useRef<HTMLDivElement>(null);
  const hint = HINTS.find(([re]) => re.test(path));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setOpen((o) => !o); }
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => { setOpen(false); }, [path]);

  if (hidden) return null;
  return (
    <>
      {open && (
        <div ref={panel} role="dialog" aria-label="Ask Pip" className="fadeup fixed bottom-24 right-4 z-50 w-[min(26rem,calc(100vw-2rem))] overflow-hidden rounded-3xl border border-line bg-surface shadow-[0_40px_80px_-30px_#000] lg:bottom-6 lg:right-24">
          <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
            <span className="text-sm font-semibold">Pip <span className="font-normal text-muted">· your brand assistant</span></span>
            <a href="/pip" className="ml-auto mr-3 text-xs text-muted underline-offset-4 hover:text-text hover:underline">Open full chat</a>
            <button className="text-muted hover:text-text" onClick={() => setOpen(false)} aria-label="Close">✕</button>
          </div>
          <div className="p-3"><AskPip compact autoFocus queued={queued} placeholder={hint?.[1] ?? "Ask Pip anything, or how to do something…"} suggestions={hint?.[2] ?? ["write a LinkedIn post about my week", "give me 5 ideas", "what can you do?"]} /></div>
        </div>
      )}
      <button data-pip="pip-dock" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label="Ask Pip (Ctrl+K)"
        className={`pip-dock ${offPhone ? "max-lg:hidden" : ""} fixed bottom-20 right-4 z-50 grid h-16 w-16 place-items-center rounded-full border border-line bg-surface shadow-[0_20px_40px_-18px_#000] transition hover:border-accent lg:bottom-6 lg:right-6`}>
        <PipAvatar mood={open ? "happy" : "idle"} size={50} />
      </button>
    </>
  );
}
