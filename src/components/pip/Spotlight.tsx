"use client";
// Pip pointing at the exact control: a ring around it, the rest dimmed, and a speech bubble with Pip.
// One-off: window "pip:highlight" { target, text } (from Pip's replies). Several in a row: window
// "pip:tour" (the first-run tour, or "show me around"), which also moves between pages. Lives in the
// app layout, so it survives page changes, and waits for each element to appear.
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { PipAvatar } from "./AskPip";

type Box = { x: number; y: number; w: number; h: number };
type Step = { href?: string; target: string; text: string };

export const TOUR: Step[] = [
  { href: "/home", target: "main-prompt", text: "This is your main box. Ask for anything here: a post, ideas, a video, a plan for the week. You can drop in videos, documents and photos too." },
  { href: "/ideas", target: "pip-dock", text: "On every other page I live down here (or press Ctrl+K). Ask me to do something, or how to do something, and I'll show you where." },
  { href: "/studio", target: "composer", text: "Videos start here. Drop in your footage or record with the teleprompter, say how you want it, and I edit it in every format." },
  { href: "/calendar", target: "autofill", text: "Approved posts wait here. I can spread them over your week and post them for you at the right time." },
  { href: "/brain", target: "accounts", text: "Your Brand Brain: what I know about you, your voice and your brand kit. Connect your accounts here so I can post and track results." },
];
const TOUR_KEY = "presence.tour.v1";

export function highlight(target: string, text: string) {
  window.dispatchEvent(new CustomEvent("pip:highlight", { detail: { target, text } }));
}
export function startTour() {
  window.dispatchEvent(new CustomEvent("pip:tour"));
}
/** Shows the tour once per browser, on the first visit to Home. */
export function useFirstTour() {
  useEffect(() => {
    let seen = true;
    try { seen = !!localStorage.getItem(TOUR_KEY); } catch { /* storage blocked: skip */ }
    if (!seen) { const t = setTimeout(startTour, 1200); return () => clearTimeout(t); }
  }, []);
}

export default function Spotlight() {
  const router = useRouter();
  const path = usePathname();
  const [shown, setShown] = useState<Step | null>(null);
  const [tour, setTour] = useState<number | null>(null);
  const [box, setBox] = useState<Box | null>(null);
  const el = useRef<HTMLElement | null>(null);

  const done = () => {
    setShown(null);
    if (tour !== null) { try { localStorage.setItem(TOUR_KEY, "done"); } catch { /* ignore */ } }
    setTour(null);
  };

  useEffect(() => {
    const on = (e: Event) => { setTour(null); setShown((e as CustomEvent<Step>).detail); };
    const onTour = () => setTour(0);
    window.addEventListener("pip:highlight", on);
    window.addEventListener("pip:tour", onTour);
    return () => { window.removeEventListener("pip:highlight", on); window.removeEventListener("pip:tour", onTour); };
  }, []);

  // tour: go to the step's page, then point
  useEffect(() => {
    if (tour === null) return;
    const s = TOUR[tour];
    if (!s) { done(); return; }
    setShown(null);
    if (s.href && s.href !== path) { router.push(s.href); return; }
    setShown(s);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tour, path]);

  // find the element (it may be on a page that is still loading), open collapsed sections, scroll to it
  useEffect(() => {
    if (!shown) return;
    let tries = 0, stop = false, userMoved = false;
    // keep it in view while the page settles (data loading in late moves things), until the user scrolls
    const moved = () => { userMoved = true; };
    window.addEventListener("wheel", moved, { passive: true });
    window.addEventListener("touchmove", moved, { passive: true });
    const find = () => {
      if (stop) return;
      const found = document.querySelector<HTMLElement>(`[data-pip="${CSS.escape(shown.target)}"]`);
      if (!found) {
        if (++tries < 40) setTimeout(find, 150);
        else if (tour !== null) setTour((t) => (t === null ? null : t + 1)); // skip a step whose control isn't there
        else setShown(null);
        return;
      }
      for (let p: HTMLElement | null = found; p; p = p.parentElement) if (p instanceof HTMLDetailsElement && !p.open) p.open = true;
      el.current = found;
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      found.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
      setTimeout(measure, reduce ? 0 : 450);
    };
    const measure = () => {
      if (!el.current) return;
      let r = el.current.getBoundingClientRect();
      // content loading in late can push it off screen: bring it back during the first few seconds
      if (!userMoved && (r.top < 0 || r.bottom > window.innerHeight) && r.height < window.innerHeight) {
        el.current.scrollIntoView({ block: "center" });
        r = el.current.getBoundingClientRect();
      }
      const next = { x: r.left - 8, y: r.top - 8, w: r.width + 16, h: r.height + 16 };
      setBox((b) => (b && Math.abs(b.x - next.x) < 0.5 && Math.abs(b.y - next.y) < 0.5 && Math.abs(b.w - next.w) < 0.5 && Math.abs(b.h - next.h) < 0.5 ? b : next));
    };
    find();
    // follow the element while it moves (smooth scroll, layout shifts, sections opening)
    const tick = setInterval(measure, 200);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => {
      stop = true; clearInterval(tick); setBox(null);
      window.removeEventListener("resize", measure); window.removeEventListener("scroll", measure, true);
      window.removeEventListener("wheel", moved); window.removeEventListener("touchmove", moved);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown]);

  useEffect(() => {
    if (!shown) return;
    const close = (e: KeyboardEvent) => { if (e.key === "Escape") done(); };
    // a single pointer: any click outside the bubble closes it and still reaches what was clicked.
    // the tour only moves with its own buttons.
    const away = (e: PointerEvent) => { if (tour === null && !(e.target as HTMLElement).closest?.(".spot-tip")) setShown(null); };
    window.addEventListener("keydown", close);
    const t = setTimeout(() => window.addEventListener("pointerdown", away, true), 300);
    return () => { clearTimeout(t); window.removeEventListener("keydown", close); window.removeEventListener("pointerdown", away, true); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, tour]);

  if (!shown || !box) return null;
  const vw = typeof window === "undefined" ? 1200 : window.innerWidth, vh = typeof window === "undefined" ? 800 : window.innerHeight;
  const below = box.y + box.h + 190 < vh;
  const left = Math.max(12, Math.min(vw - 352, box.x));
  const last = tour !== null && tour === TOUR.length - 1;
  return (
    <div className="spot-wrap" role="dialog" aria-live="polite" aria-label={tour !== null ? `Tour, step ${tour + 1} of ${TOUR.length}` : "Pip is pointing at something"}>
      <div className="spot-ring" style={{ left: box.x, top: box.y, width: box.w, height: box.h }} />
      <div className="spot-tip" style={{ left, ...(below ? { top: box.y + box.h + 12 } : { top: Math.max(12, box.y - 12), transform: "translateY(-100%)" }) }}>
        <PipAvatar mood={tour === 0 ? "wave" : "talk"} size={40} />
        <div className="min-w-0">
          <p className="text-sm leading-relaxed">{shown.text}</p>
          {tour === null ? (
            <button className="btn btn-sm btn-accent mt-2.5" onClick={done} autoFocus>Got it</button>
          ) : (
            <div className="mt-2.5 flex items-center gap-2">
              <button className="btn btn-sm btn-accent" onClick={() => (last ? done() : setTour(tour + 1))} autoFocus>{last ? "Let's start" : `Next · ${tour + 1}/${TOUR.length}`}</button>
              {!last && <button className="text-xs text-muted hover:text-text" onClick={done}>Skip tour</button>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** Drop on a page to run the tour on someone's first visit. */
export function FirstTour() {
  useFirstTour();
  return null;
}
