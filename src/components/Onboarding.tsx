"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { BrainData, Kit } from "@/lib/brain";
import { KitFields, ListInput, Patch, PostsInput, saveBrainPatch } from "./BrainFields";
import { Logo } from "./ui";

type Step = { id: string; q: string; why: string; render: (b: BrainData, set: (p: Patch) => void) => React.ReactNode; done: (b: BrainData) => boolean };

const STEPS: Step[] = [
  { id: "you", q: "First, who are you on camera and on the page?", why: "Goes on your lower-thirds, carousels and quote cards.",
    done: (b) => !!b.kit.name,
    render: (b, set) => (
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="lab">Your name<input className="field" autoFocus value={b.kit.name} onChange={(e) => set({ kit: { name: e.target.value } })} /></label>
        <label className="lab">Title<input className="field" placeholder="Founder, Acme" value={b.kit.title} onChange={(e) => set({ kit: { title: e.target.value } })} /></label>
        <label className="lab sm:col-span-2">Handle (optional)<input className="field" placeholder="@you" value={b.kit.handle} onChange={(e) => set({ kit: { handle: e.target.value } })} /></label>
      </div>
    ) },
  { id: "work", q: "What do you do, and who do you want to reach?", why: "So every idea is for the right people.",
    done: (b) => !!b.role && !!b.audience,
    render: (b, set) => (
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="lab">Your role<input className="field" placeholder="Founder & CEO" value={b.role} onChange={(e) => set({ role: e.target.value })} /></label>
        <label className="lab">Company<input className="field" value={b.company} onChange={(e) => set({ company: e.target.value })} /></label>
        <label className="lab sm:col-span-2">Your audience<input className="field" placeholder="Early-stage founders in India hiring their first team" value={b.audience} onChange={(e) => set({ audience: e.target.value })} /></label>
        <label className="lab sm:col-span-2">What do you want from posting? (optional)<input className="field" placeholder="Inbound clients, hiring, fundraising, a new job…" value={b.goals} onChange={(e) => set({ goals: e.target.value })} /></label>
      </div>
    ) },
  { id: "pillars", q: "Which 3–5 topics do you want to be known for?", why: "Your content pillars. Every idea maps to one.",
    done: (b) => b.pillars.length >= 3,
    render: (b, set) => <ListInput value={b.pillars} max={5} onChange={(v) => set({ pillars: v })} placeholder="e.g. Hiring your first 10 people (press Enter)" /> },
  { id: "opinions", q: "What do you believe that most people in your field don't?", why: "Opinions and hot takes make the best posts. One line each is enough.",
    done: (b) => b.opinions.length >= 1,
    render: (b, set) => <ListInput value={b.opinions} onChange={(v) => set({ opinions: v })} placeholder="e.g. Cold email still beats LinkedIn DMs" /> },
  { id: "story", q: "How did you get here? The short version.", why: "Your career story, in your own words. We'll never add details you didn't give.",
    done: (b) => !!b.story,
    render: (b, set) => <textarea className="field min-h-40" value={b.story} onChange={(e) => set({ story: e.target.value })} placeholder="Started as an engineer at…, quit in 2021 to…, what changed…" /> },
  { id: "wins", q: "A few wins and lessons, with real details.", why: "The raw material for stories. Numbers here are the only numbers we'll ever use.",
    done: (b) => b.wins.length >= 1,
    render: (b, set) => <ListInput value={b.wins} onChange={(v) => set({ wins: v })} placeholder="e.g. Lost our biggest client in month 3; learned to never…" /> },
  { id: "words", q: "Words you use, and words you'd never use.", why: "Small thing, big difference in sounding like you.",
    done: (b) => b.wordsUse.length + b.wordsAvoid.length > 0,
    render: (b, set) => (
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="lab">You say<ListInput value={b.wordsUse} onChange={(v) => set({ wordsUse: v })} placeholder="e.g. folks, ship it" /></div>
        <div className="lab">Never say<ListInput value={b.wordsAvoid} onChange={(v) => set({ wordsAvoid: v })} placeholder="e.g. synergy, hustle" /></div>
      </div>
    ) },
  { id: "samples", q: "Paste a few things you've written or said.", why: "Past posts, a newsletter, a talk transcript. This is how we learn your voice. Separate posts with a line of ---.",
    done: (b) => b.samples.length >= 1,
    render: (b, set) => <PostsInput value={b.samples} onChange={(v) => set({ samples: v })} placeholder={"Your first post…\n---\nYour second post…"} /> },
  { id: "liked", q: "Any posts by others you wish you'd written?", why: "Style reference only. We never copy them.",
    done: (b) => b.likedPosts.length >= 1,
    render: (b, set) => <PostsInput value={b.likedPosts} onChange={(v) => set({ likedPosts: v })} placeholder="Paste a post you like…" /> },
  { id: "kit", q: "Last: your look.", why: "Colours, fonts and your headshot, used automatically on carousels, cards and videos.",
    done: (b) => !!b.kit.headshot,
    render: (b, set) => <KitFields kit={b.kit} onChange={(k) => set({ kit: k })} /> },
];

export default function Onboarding({ initial }: { initial: BrainData }) {
  const router = useRouter();
  const [b, setB] = useState(initial);
  const [i, setI] = useState(Math.min(initial.step, STEPS.length - 1));
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");
  const pending = useRef<Patch>({});
  const top = useRef<HTMLDivElement>(null);
  const step = STEPS[i];

  const set = (p: Patch) => {
    pending.current = { ...pending.current, ...p, kit: { ...pending.current.kit, ...p.kit } };
    if (!p.kit) delete pending.current.kit;
    setB((cur) => ({ ...cur, ...p, kit: { ...cur.kit, ...(p.kit ?? {}) } } as BrainData));
    // images are saved by their own upload call; keep them in the local state only
  };

  async function go(to: number, finish = false) {
    setSaving(true);
    setErr("");
    try {
      const patch: Patch = { ...pending.current, kit: { ...b.kit }, step: to };
      if (finish) patch.onboarded = true;
      const r = await saveBrainPatch(patch);
      pending.current = {};
      setB(r.brain);
      if (finish) { router.push("/ideas?first=1"); router.refresh(); return; }
      setI(to);
      top.current?.scrollIntoView({ behavior: "smooth" });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Could not save");
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => { top.current?.focus(); }, [i]);
  const last = i === STEPS.length - 1;

  return (
    <div className="mx-auto max-w-2xl px-4 py-6 sm:py-10">
      <div className="mb-8 flex items-center justify-between">
        <Logo />
        <button className="text-sm text-muted hover:text-text" onClick={() => go(i, true)}>Skip setup for now</button>
      </div>
      <div className="bar mb-2"><i style={{ transform: `scaleX(${(i + 1) / STEPS.length})` }} /></div>
      <p className="tag mb-10">Brand Brain · {i + 1} of {STEPS.length}</p>

      <div ref={top} tabIndex={-1} className="fadeup outline-none" key={step.id}>
        <div className="mb-6 flex gap-3">
          <span className="mt-1 grid h-8 w-8 flex-none place-items-center rounded-full border-2 border-accent"><span className="h-2 w-2 rounded-full bg-accent" /></span>
          <div>
            <h1 className="text-2xl font-semibold leading-tight sm:text-3xl">{step.q}</h1>
            <p className="mt-2 text-muted">{step.why}</p>
          </div>
        </div>
        <div className="card p-4 sm:p-6">{step.render(b, set)}</div>
        {step.id === "samples" && b.voice.summary.length > 0 && (
          <div className="card mt-4 p-5">
            <p className="tag mb-3">What we learned so far</p>
            <ul className="grid gap-1.5 text-sm">{b.voice.summary.map((s) => <li key={s}>— {s}</li>)}</ul>
          </div>
        )}
      </div>

      {err && <p className="mt-4 text-sm text-danger" role="alert">{err}</p>}
      <div className="mt-6 flex items-center justify-between gap-3">
        <button className="btn btn-ghost" disabled={i === 0 || saving} onClick={() => go(i - 1)}>Back</button>
        <div className="flex gap-2">
          {!step.done(b) && !last && <button className="btn btn-ghost" disabled={saving} onClick={() => go(i + 1)}>Skip</button>}
          {last ? <button className="btn btn-accent" disabled={saving} onClick={() => go(i, true)}>{saving ? "Saving…" : "Get my first ideas"}</button>
            : <button className="btn" disabled={saving} onClick={() => go(i + 1)}>{saving ? "Saving…" : "Next"}</button>}
        </div>
      </div>
    </div>
  );
}

export type { Kit };
