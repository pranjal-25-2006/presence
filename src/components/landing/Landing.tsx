"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Iconify } from "@/lib/icons";
import Pip3D from "@/components/pip/Pip3D";
import type { PipState } from "@/components/pip/pipModel";
import { PipAvatar } from "@/components/pip/AskPip";
import SlidePreview from "@/components/SlidePreview";
import { Logo } from "@/components/ui";
import { DEFAULT_KIT } from "@/lib/brain";
import { documentHtml, slideBody } from "@/lib/slides";
import type { Slide } from "@/db/schema";
import { useLandingMotion, useStepObserver, Words } from "./motion";
import { TEMPLATES } from "@/lib/editTemplates";
import { CREDIT_COST, CREDIT_LABEL, CREDIT_LIST, fmtInr, PLAN_IDS, PLANS } from "@/lib/plans";

const STEPS: { state: PipState; tag: string; title: string; body: string; ask: string; icon: string }[] = [
  { state: "talk", tag: "01 · Brain", title: "Ten minutes, once.", body: "Pip interviews you: what you do, who you talk to, what you believe, the wins and the mistakes. Paste a few old posts and Pip learns how you write: sentence length, emoji, the words you'd never use.", ask: "I also talk about remote teams", icon: "solar:user-speak-rounded-linear" },
  { state: "thinking", tag: "02 · Ideas", title: "Ideas from your own life.", body: "Every week, a board of 10–15 ideas built from your stories and opinions, and later from what actually got comments. No generic “5 tips for productivity”.", ask: "give me ideas about hiring mistakes", icon: "solar:lightbulb-bolt-linear" },
  { state: "happy", tag: "03 · Create", title: "One idea, every format.", body: "A LinkedIn post, an X thread, a carousel on your colours, a quote card with your face, or a 30-second script. Then just tell Pip what to change: “shorter”, “add the story about my first hire”.", ask: "turn this into a carousel, make slide 2 punchier", icon: "solar:pen-new-square-linear" },
  { state: "wave", tag: "04 · Video", title: "Talk once. Get edited reels.", body: "Read the script off a teleprompter in your browser and say how you want it: “energetic, karaoke captions, under 40 seconds”. Ums and retakes go, captions and your name go on, and you get 4:5, 9:16, 1:1 and 16:9 from one take.", ask: "energetic, karaoke captions, under 40 seconds", icon: "solar:videocamera-record-linear" },
  { state: "happy", tag: "05 · Publish", title: "It posts itself.", body: "Approve from your phone, say “post 3 times a week”, and Pip fills the calendar and posts to LinkedIn, Instagram, X and YouTube. The likes and comments come back and next week's ideas get sharper.", ask: "post 3 times a week", icon: "solar:calendar-mark-linear" },
];

const DEMOS: { ask: string; reply: string; result: string[] }[] = [
  { ask: "write a carousel about hiring your first 10 people", reply: "Done: 7 slides on your colours, with your face on the last one. I left two [brackets] for numbers only you know.", result: ["Cover · Hire slow", "01 · Write the scorecard first", "02 · Trial projects beat interviews", "CTA · Follow for more"] },
  { ask: "make the video snappier and change the hook to Hire slow", reply: "On it: tighter cuts, new hook title. The new cut appears in about a minute, in every format.", result: ["Pauses trimmed harder", "Hook: “Hire slow”", "Re-rendering 4:5 · 9:16 · 1:1"] },
  { ask: "post 3 times a week", reply: "I scheduled your 3 approved drafts for Mon, Wed and Fri mornings. They'll post themselves.", result: ["Mon 9:00 · LinkedIn post", "Wed 9:00 · Carousel", "Fri 12:00 · X thread"] },
];

const PRICES = PLAN_IDS.map((id) => ({ id, ...PLANS[id] }));

const FAQ = [
  ["Will it sound like AI?", "Pip writes from your own stories and past posts, blocks a list of AI clichés, and flags any number or claim you didn't give it so you can confirm it. Nothing posts until you approve it."],
  ["What is Pip?", "Pip is the assistant inside Presence. Every screen has a prompt box: ask for a post, an edit, a schedule or a video edit in plain words and Pip does it, then tells you what changed."],
  ["How much time does it take?", "About ten minutes to set up your Brain. After that the weekly loop is picking ideas, skimming drafts and recording one short video. We designed it for 15 minutes a week."],
  ["Does it post for me?", "Yes, once you connect your accounts (LinkedIn, Instagram Business or Creator, X, YouTube and more). You can also copy and post by hand."],
  ["Who owns my content?", "You do. Source videos are deleted after 30 days unless you keep them, and you can export or delete everything from Settings."],
];

const SAMPLE_KIT = { ...DEFAULT_KIT, name: "Your Name", handle: "@yourname", title: "Founder", cta: "Follow for more" };
const SAMPLE_SLIDES: Slide[] = [
  { layout: "cover", kicker: "HIRING", title: "Hire **slow**, even when you're drowning", body: "Swipe →" },
  { layout: "beforeafter", kicker: "", title: "What changed", body: "Before: hired whoever replied first || After: a one-page scorecard for every role" },
  { layout: "framework", kicker: "HOW", title: "Our 3-step trial", body: "Paid 2-day project || Review with the team || Decide in 24 hours" },
];

function Orbit() {
  // four formats floating around Pip, tilting with the pointer (CSS 3D, transforms only)
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches || matchMedia("(pointer: coarse)").matches) return;
    let raf = 0;
    const onMove = (e: PointerEvent) => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        el.style.setProperty("--rx", `${((e.clientY / innerHeight) - 0.5) * -10}deg`);
        el.style.setProperty("--ry", `${((e.clientX / innerWidth) - 0.5) * 14}deg`);
      });
    };
    const reset = () => { el.style.setProperty("--rx", "0deg"); el.style.setProperty("--ry", "0deg"); };
    addEventListener("pointermove", onMove, { passive: true });
    addEventListener("blur", reset);
    return () => { removeEventListener("pointermove", onMove); removeEventListener("blur", reset); cancelAnimationFrame(raf); };
  }, []);
  return (
    <div ref={ref} className="orbit" aria-hidden>
      <div className="orbit-card oc-1"><p className="tag !text-[.58rem]">LinkedIn post</p><p className="mt-1.5 text-[.78rem] font-semibold leading-snug">I hired too fast in year one. Here&apos;s what I do now.</p><div className="mt-2 grid gap-1">{[92, 80, 86, 60].map((w, i) => <i key={i} className="block h-1 rounded bg-white/10" style={{ width: `${w}%` }} />)}</div></div>
      <div className="orbit-card oc-2 oc-accent"><p className="font-mono text-[.55rem] tracking-[.16em] opacity-70">CAROUSEL · 1/7</p><p className="display mt-1.5 text-[1.35rem] leading-[.95]">5 hiring mistakes</p><p className="mt-2 text-[.6rem] font-semibold opacity-70">Swipe →</p></div>
      <div className="orbit-card oc-3"><p className="tag !text-[.58rem]">Video · 9:16</p><div className="mt-2 grid aspect-[9/12] place-items-end rounded-lg bg-surface-2 p-1.5"><p className="display w-full text-center text-[.8rem]">HIRE <span className="text-accent">SLOW</span></p></div><p className="mt-1.5 w-fit rounded bg-accent px-1 text-[.55rem] font-bold text-[var(--on-accent)]">Your Name · Founder</p></div>
      <div className="orbit-card oc-4"><p className="serif text-3xl leading-none text-accent">“</p><p className="serif text-[.95rem] leading-tight">The best hire is the one you were scared to wait for.</p></div>
    </div>
  );
}

function PromptDemo() {
  const [i, setI] = useState(0);
  const [typed, setTyped] = useState("");
  const [phase, setPhase] = useState<"typing" | "thinking" | "done">("typing");
  const demo = DEMOS[i];
  useEffect(() => {
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) { setTyped(demo.ask); setPhase("done"); return; }
    setTyped(""); setPhase("typing");
    let n = 0;
    const t = setInterval(() => {
      n += 1;
      setTyped(demo.ask.slice(0, n));
      if (n >= demo.ask.length) { clearInterval(t); setPhase("thinking"); setTimeout(() => setPhase("done"), 900); }
    }, 28);
    return () => clearInterval(t);
  }, [i, demo.ask]);
  return (
    <div className="reveal-up grid gap-6 lg:grid-cols-[1fr_1.1fr] lg:items-center">
      <div>
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Example requests">
          {DEMOS.map((d, k) => (
            <button key={k} role="tab" aria-selected={i === k} onClick={() => setI(k)} className={`chip text-left ${i === k ? "chip-on" : "hover:text-text"}`}>{d.ask}</button>
          ))}
        </div>
        <p className="mt-4 text-sm text-muted">An example of how it works. Pick a request to see what Pip does.</p>
      </div>
      <div className="askpip p-5" aria-live="polite">
        <div className="flex items-start gap-3">
          <PipAvatar mood={phase === "thinking" ? "thinking" : phase === "done" ? "happy" : "idle"} size={56} />
          <div className="min-w-0 flex-1 grid gap-3">
            <div className="askpip-field"><p className="min-h-6 flex-1 text-[.95rem]">{typed}<span className="caret" aria-hidden /></p><span className="askpip-send" aria-hidden><Iconify icon="solar:arrow-right-linear" className="h-4 w-4" /></span></div>
            {phase === "thinking" && <span className="flex gap-1 px-1 py-2" aria-label="Pip is working"><i className="pip-dot" /><i className="pip-dot" /><i className="pip-dot" /></span>}
            {phase === "done" && (
              <div className="fadeup grid gap-3">
                <p className="rounded-2xl rounded-tl-sm border border-line px-3 py-2 text-sm text-muted">{demo.reply}</p>
                <ul className="flex flex-wrap gap-1.5">{demo.result.map((r) => <li key={r} className="plan-chip">{r}</li>)}</ul>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Landing() {
  useLandingMotion();
  const [step, setStep] = useState(0);
  useStepObserver("[data-step]", setStep);
  const slides = SAMPLE_SLIDES.map((s, k) => documentHtml([slideBody(s, k, 7, SAMPLE_KIT, { aspect: "4:5" })], SAMPLE_KIT, "4:5"));
  const [heroPip, setHeroPip] = useState<PipState>("wave");
  useEffect(() => { const t = setTimeout(() => setHeroPip("idle"), 2600); return () => clearTimeout(t); }, []);

  return (
    <div className="landing overflow-x-clip">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-accent focus:px-3 focus:py-2 focus:text-[var(--on-accent)]">Skip to content</a>
      <header className="fixed inset-x-0 top-0 z-40 border-b border-transparent bg-bg/70 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-4 sm:px-8">
          <Logo href="/" />
          <nav className="flex items-center gap-1 text-sm" aria-label="Main">
            <a href="#pip" className="hidden rounded-full px-3 py-2 text-muted hover:text-text md:inline">Meet Pip</a>
            <a href="#edits" className="hidden rounded-full px-3 py-2 text-muted hover:text-text md:inline">Video editor</a>
            <a href="#pricing" className="hidden rounded-full px-3 py-2 text-muted hover:text-text md:inline">Pricing</a>
            <Link href="/login" className="rounded-full px-3 py-2 text-muted hover:text-text">Sign in</Link>
            <Link href="/signup" className="btn btn-sm btn-accent ml-1">Start free</Link>
          </nav>
        </div>
      </header>

      <main id="main">
        {/* ---------------------------------------------------------------- hero */}
        <section className="hero relative mx-auto grid min-h-[100svh] max-w-7xl items-center gap-8 px-4 pb-16 pt-28 sm:px-8 lg:grid-cols-[1.05fr_1fr] lg:pt-24">
          <div className="hero-glow" aria-hidden />
          <div className="relative z-10">
            <p className="tag mb-6 flex items-center gap-2"><span className="h-1.5 w-1.5 rounded-full bg-accent" />Your personal brand team, in one assistant</p>
            <Words as="h1" text="Your brand, built in 15 minutes a week" accent="built" className="display text-[3.1rem] leading-[.9] sm:text-[5.2rem] xl:text-[6.2rem]" />
            <p className="hero-sub mt-7 max-w-lg text-lg leading-relaxed text-muted">Meet Pip. Tell it what you know, and it turns that into posts, carousels and edited videos that sound and look like you. Then it posts them.</p>
            <div className="hero-cta mt-9 flex flex-wrap items-center gap-3">
              <Link href="/signup" className="btn btn-accent !px-6 !py-3.5">Build my Brand Brain<Iconify icon="solar:arrow-right-linear" className="h-4 w-4" /></Link>
              <a href="#pip" className="btn btn-ghost !px-6 !py-3.5">See how Pip works</a>
            </div>
            <p className="hero-sub mt-6 text-sm text-muted">Free plan, no card. Works for founders, consultants, coaches and anyone who knows more than they post.</p>
          </div>
          <div className="hero-stage relative z-0 mx-auto aspect-square w-full max-w-[34rem]">
            <div className="stage-floor" aria-hidden />
            <Orbit />
            <Pip3D state={heroPip} className="absolute inset-[8%]" label="Pip, the Presence assistant, waving" />
          </div>
        </section>

        {/* ---------------------------------------------------------------- Pip story */}
        <section id="pip" className="relative mx-auto max-w-7xl px-4 py-24 sm:px-8">
          <div className="reveal mb-16 max-w-3xl">
            <p className="tag mb-4">Meet Pip</p>
            <Words text="Like having a ghostwriter, editor and social manager who already knows you" accent="knows" className="display text-4xl sm:text-6xl" />
          </div>
          <div id="how" className="grid gap-10 lg:grid-cols-[0.9fr_1.1fr]">
            <div className="lg:sticky lg:top-24 lg:h-[calc(100svh-8rem)]">
              <div className="story-stage relative mx-auto aspect-square w-full max-w-md lg:max-w-none">
                <div className="stage-floor" aria-hidden />
                <Pip3D state={STEPS[step].state} follow={false} className="absolute inset-[6%]" label={`Pip: ${STEPS[step].tag}`} />
                <div key={step} className="speech fadeup" aria-live="polite">
                  <PipAvatar mood="talk" size={28} />
                  <span>“{STEPS[step].ask}”</span>
                </div>
              </div>
            </div>
            <ol className="grid gap-[28vh] py-[10vh] lg:py-[22vh]">
              {STEPS.map((s, k) => (
                <li key={s.tag} data-step={k} className={`step ${k === step ? "is-on" : ""}`}>
                  <p className="tag mb-4 flex items-center gap-2"><Iconify icon={s.icon} className="h-4 w-4 text-accent" />{s.tag}</p>
                  <h3 className="display text-4xl sm:text-5xl">{s.title}</h3>
                  <p className="mt-4 max-w-lg text-lg leading-relaxed text-muted">{s.body}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* ---------------------------------------------------------------- edit templates */}
        <section id="edits" className="relative mx-auto max-w-7xl px-4 py-24 sm:px-8">
          <div className="reveal mb-12 flex flex-wrap items-end justify-between gap-6">
            <div className="max-w-2xl">
              <p className="tag mb-4">The video editor</p>
              <Words text={`${TEMPLATES.length} ready-made edits, tuned for founders`} accent="founders" className="display text-4xl sm:text-6xl" />
            </div>
            <p className="reveal-up max-w-sm text-muted">Pick one, say how you want it, and Pip edits: ums and retakes cut, captions, punch-in zooms on key lines, studio-clean audio, a colour look, your name and your end card. Then change anything in plain words, or undo.</p>
          </div>
          <ul className="reveal-up grid grid-cols-2 gap-2.5 md:grid-cols-3 lg:grid-cols-5">
            {TEMPLATES.map((t) => (
              <li key={t.id} className="tpl-card">
                <Iconify icon={t.icon} className="mb-3 h-6 w-6" />
                <p className="text-sm font-semibold leading-tight">{t.name}</p>
                <p className="mt-1 text-xs leading-snug text-muted">{t.tagline}</p>
              </li>
            ))}
          </ul>
        </section>

        {/* ---------------------------------------------------------------- prompt box (light sheet) */}
        <div className="paper mx-2 !rounded-[36px] sm:mx-4">
        <section className="relative mx-auto max-w-7xl px-4 py-24 sm:px-8">
          <div className="reveal mb-12 max-w-3xl">
            <p className="tag mb-4">One prompt box, every step</p>
            <Words text="Just say what you want" accent="say" className="display text-4xl sm:text-6xl" />
            <p className="reveal-up mt-5 max-w-xl text-lg text-muted">Writing, editing, video, scheduling: every screen has Pip&apos;s prompt box, and Pip actually does the work instead of telling you how.</p>
          </div>
          <PromptDemo />
        </section>

        </div>
        {/* ---------------------------------------------------------------- formats */}
        <section className="relative mx-auto max-w-7xl px-4 py-24 sm:px-8">
          <div className="reveal mb-12 flex flex-wrap items-end justify-between gap-6">
            <div className="max-w-2xl">
              <p className="tag mb-4">Made by Presence</p>
              <Words text="On your colours, with your face" accent="face" className="display text-4xl sm:text-6xl" />
            </div>
            <p className="reveal-up max-w-sm text-muted">These are real slides from Presence&apos;s templates with a sample brand kit. Yours use your colours, fonts and headshot automatically. PDF for LinkedIn, PNGs for Instagram.</p>
          </div>
          <div className="fmt-row grid gap-4 [perspective:1400px] sm:grid-cols-3">
            {slides.map((html, k) => (
              <div key={k} className="fmt-card"><SlidePreview html={html} w={1080} h={1350} label={`Example slide ${k + 1}`} /></div>
            ))}
          </div>
          <ul className="reveal-up mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[["solar:document-text-linear", "Posts and threads", "LinkedIn, X, Instagram, with 3 hooks each"], ["solar:gallery-wide-linear", "Carousels", "6–10 slides, drag to reorder"], ["solar:videocamera-record-linear", "Edited video", "Captions, name, 4 formats from one take"], ["solar:chat-square-like-linear", "Quote cards", "Your best line, with your headshot"]].map(([ic, t, d]) => (
              <li key={t} className="card lift p-5"><Iconify icon={ic} className="mb-4 h-6 w-6 text-accent" /><p className="font-semibold">{t}</p><p className="mt-1 text-sm text-muted">{d}</p></li>
            ))}
          </ul>
        </section>

        {/* ---------------------------------------------------------------- pricing (light sheet) */}
        <div className="paper mx-2 !rounded-[36px] sm:mx-4">
        <section id="pricing" className="relative mx-auto max-w-7xl px-4 py-24 sm:px-8">
          <div className="reveal mb-12 max-w-3xl">
            <p className="tag mb-4">Pricing</p>
            <Words text="Less than one hour of a ghostwriter" accent="ghostwriter" className="display text-4xl sm:text-6xl" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {PRICES.map((p) => (
              <div key={p.id} className={`reveal-up card relative flex flex-col p-6 ${p.featured ? "price-featured" : ""}`}>
                {p.featured && <span className="absolute -top-3 left-6 rounded-full bg-accent px-2.5 py-1 text-[.68rem] font-bold text-[var(--on-accent)] ring-1 ring-[var(--ink)]">Most picked</span>}
                <h3 className="font-semibold">{p.name}</h3>
                <p className="text-xs text-muted">{p.blurb}</p>
                <p className="display mt-4 text-5xl sm:text-6xl">{p.priceInr ? fmtInr(p.priceInr) : "₹0"}</p>
                <p className="mt-1 text-xs text-muted">{p.priceInr ? "per month" : "forever"} · <b className="font-semibold text-[var(--ink)]">{p.credits.toLocaleString("en-IN")} credits</b> a month</p>
                <ul className="mt-6 grid gap-2.5 text-sm">
                  {p.items.slice(1).map((x) => <li key={x} className="flex gap-2 text-muted"><Iconify icon="solar:check-circle-linear" className="mt-0.5 h-4 w-4 flex-none text-accent" />{x}</li>)}
                </ul>
                <Link href="/signup" className={`btn mt-8 ${p.featured ? "btn-accent" : "btn-ghost"}`}>{p.priceInr ? `Start with ${p.name}` : "Start free"}</Link>
              </div>
            ))}
          </div>
          <div className="reveal-up card mt-6 p-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="font-semibold">How credits work</h3>
              <p className="text-sm text-muted">Fresh credits every month. If something fails, you get them back.</p>
            </div>
            <ul className="mt-4 grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
              {CREDIT_LIST.map((a) => (
                <li key={a} className="flex items-center justify-between gap-3 border-b border-[var(--paper-line)] pb-2">
                  <span className="text-muted">{CREDIT_LABEL[a]}</span><span className="font-semibold tabular-nums">{CREDIT_COST[a]}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        </div>
        {/* ---------------------------------------------------------------- FAQ */}
        <section className="mx-auto max-w-3xl px-4 py-24 sm:px-8">
          <div className="reveal mb-10"><p className="tag mb-4">Questions</p><Words text="The honest answers" className="display text-4xl sm:text-5xl" /></div>
          <div className="grid gap-3">
            {FAQ.map(([q, a]) => (
              <details key={q} className="faq card group p-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold">{q}<Iconify icon="solar:add-circle-linear" className="h-5 w-5 flex-none text-muted transition group-open:rotate-45" /></summary>
                <p className="mt-3 leading-relaxed text-muted">{a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* ---------------------------------------------------------------- outro */}
        <section className="outro relative overflow-hidden px-4 py-28 text-center sm:px-8">
          <p className="outro-line display whitespace-nowrap text-[18vw] leading-none text-white/[.04]" aria-hidden>say it · post it · say it · post it</p>
          <div className="relative -mt-[12vw]">
            <div className="mx-auto h-48 w-48 sm:h-60 sm:w-60"><Pip3D state="wave" className="h-full w-full" label="Pip waving" /></div>
            <h2 className="display mt-2 text-5xl sm:text-7xl">You know enough. <span className="serif normal-case text-accent">Say it.</span></h2>
            <Link href="/signup" className="btn btn-accent mt-9 !px-7 !py-4">Start free with Pip</Link>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 border-t border-line px-4 py-8 text-sm text-muted sm:px-8">
        <Logo href="/" />
        <nav className="flex gap-5" aria-label="Legal">
          <Link href="/privacy" className="hover:text-text">Privacy</Link>
          <Link href="/terms" className="hover:text-text">Terms</Link>
          <Link href="/refunds" className="hover:text-text">Refunds</Link>
        </nav>
        <p className="w-full text-xs">Pip is rendered live with Three.js; icons from Solar via Iconify.</p>
      </footer>
    </div>
  );
}
