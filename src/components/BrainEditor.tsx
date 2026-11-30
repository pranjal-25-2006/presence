"use client";
import { useMemo, useRef, useState } from "react";
import type { BrainData } from "@/lib/brain";
import { api } from "@/lib/client";
import { documentHtml, slideBody, SLIDE_SIZE } from "@/lib/slides";
import { KitFields, ListInput, Patch, PostsInput, saveBrainPatch } from "./BrainFields";
import SlidePreview from "./SlidePreview";
import SocialAccounts from "./SocialAccounts";
import { usePipDone } from "./pip/AskPip";

function Section({ id, pip, title, hint, children, open = false }: { id?: string; pip?: string; title: string; hint?: string; children: React.ReactNode; open?: boolean }) {
  return (
    <details id={id} data-pip={pip} className="card group scroll-mt-20 p-5" open={open}>
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
        <span><span className="font-semibold">{title}</span>{hint && <span className="ml-2 text-sm text-muted">{hint}</span>}</span>
        <span className="text-muted transition group-open:rotate-45" aria-hidden>+</span>
      </summary>
      <div className="mt-4">{children}</div>
    </details>
  );
}

export default function BrainEditor({ initial, ai, score: initialScore }: { initial: BrainData; ai: boolean; score: { score: number; missing: string[] } }) {
  const [b, setB] = useState(initial);
  const [score, setScore] = useState(initialScore);
  const [state, setState] = useState("");
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [voiceErr, setVoiceErr] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const pending = useRef<Patch>({});
  usePipDone(async (r) => {
    if (r.intent !== "brain_add") return;
    try { const j = await api<{ brain: BrainData; score: typeof score }>("/api/brain"); setB(j.brain); setScore(j.score); } catch { /* ignore */ }
  });

  const set = (p: Patch) => {
    setB((cur) => ({ ...cur, ...p, kit: { ...cur.kit, ...(p.kit ?? {}) } } as BrainData));
    pending.current = { ...pending.current, ...p, ...(p.kit ? { kit: { ...pending.current.kit, ...p.kit } } : {}) };
    setState("Saving…");
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      const patch = pending.current;
      pending.current = {};
      try {
        const r = await saveBrainPatch(patch);
        setScore(r.score);
        setB((cur) => ({ ...cur, voice: r.brain.voice }));
        setState("Saved");
      } catch (e) { setState((e as Error).message); }
    }, 700);
  };

  async function analyse() {
    setVoiceBusy(true); setVoiceErr("");
    try { const r = await api<{ voice: BrainData["voice"] }>("/api/brain/voice", { method: "POST" }); setB((cur) => ({ ...cur, voice: r.voice })); }
    catch (e) { setVoiceErr((e as Error).message); }
    setVoiceBusy(false);
  }

  const preview = useMemo(() => documentHtml([slideBody({ layout: "cover", kicker: b.pillars[0] ?? "YOUR TOPIC", title: b.opinions[0] ?? "Your **big idea** goes here", body: "Swipe →" }, 0, 6, b.kit,
    { headshot: b.kit.headshot ? `/api/media/${b.kit.headshot}` : undefined, aspect: "4:5" })], b.kit, "4:5"), [b.kit, b.pillars, b.opinions]);

  const v = b.voice;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <div className="mb-2 flex flex-wrap items-center gap-4">
        <div className="min-w-48 flex-1"><div className="bar"><i style={{ transform: `scaleX(${score.score / 100})` }} /></div></div>
        <span className="text-sm">{score.score}% complete</span>
        <span className="text-xs text-muted" role="status">{state}</span>
      </div>
      {score.missing.length > 0 && <p className="text-sm text-muted">Still missing: {score.missing.join(", ")}.</p>}

      <Section title="What we learned about your voice" hint={v.by ? `by ${v.by === "local analysis" ? "local analysis" : "AI"}` : ""} open>
        {v.summary.length ? (
          <ul className="grid gap-1.5 text-sm">{v.summary.map((s) => <li key={s}>— {s}</li>)}</ul>
        ) : <p className="text-sm text-muted">Paste a few of your own posts below and we&apos;ll describe how you write.</p>}
        {v.tone && <p className="mt-3 text-sm"><span className="text-muted">Tone:</span> {v.tone}</p>}
        {(v.doList?.length || v.dontList?.length) ? (
          <div className="mt-3 grid gap-3 sm:grid-cols-2 text-sm">
            <div><p className="tag mb-1.5">Do</p><ul className="grid gap-1">{v.doList?.map((x) => <li key={x}>— {x}</li>)}</ul></div>
            <div><p className="tag mb-1.5">Don&apos;t</p><ul className="grid gap-1">{v.dontList?.map((x) => <li key={x}>— {x}</li>)}</ul></div>
          </div>
        ) : null}
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button className="btn btn-ghost btn-sm" disabled={voiceBusy || !b.samples.length} onClick={analyse}>{voiceBusy ? "Reading your posts…" : ai ? "Build my voice profile with AI" : "Re-run voice analysis"}</button>
          {!ai && <span className="text-xs text-muted">Connect AI for tone and habits; the stats above are computed locally.</span>}
        </div>
        {voiceErr && <p className="mt-2 text-sm text-danger">{voiceErr}</p>}
      </Section>

      <Section id="accounts" pip="accounts" title="Connected accounts" hint="post and pull results automatically" open><SocialAccounts /></Section>
      <Section title="About you" open>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="lab">Role<input className="field" value={b.role} onChange={(e) => set({ role: e.target.value })} /></label>
          <label className="lab">Company<input className="field" value={b.company} onChange={(e) => set({ company: e.target.value })} /></label>
          <label className="lab sm:col-span-2">Audience<input className="field" value={b.audience} onChange={(e) => set({ audience: e.target.value })} /></label>
          <label className="lab sm:col-span-2">Goal<input className="field" value={b.goals} onChange={(e) => set({ goals: e.target.value })} /></label>
        </div>
      </Section>
      <Section pip="pillars" title="Pillars" hint={`${b.pillars.length}/5`}><ListInput value={b.pillars} max={5} onChange={(x) => set({ pillars: x })} placeholder="A topic you want to be known for" /></Section>
      <Section title="Opinions and hot takes" hint={String(b.opinions.length)}><ListInput value={b.opinions} onChange={(x) => set({ opinions: x })} placeholder="Something you believe that others don't" /></Section>
      <Section title="Career story"><textarea className="field min-h-40" value={b.story} onChange={(e) => set({ story: e.target.value })} /></Section>
      <Section title="Wins and lessons" hint={String(b.wins.length)}><ListInput value={b.wins} onChange={(x) => set({ wins: x })} placeholder="A real win or lesson, with details" /></Section>
      <Section title="Words">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="lab">You say<ListInput value={b.wordsUse} onChange={(x) => set({ wordsUse: x })} placeholder="a word or phrase" /></div>
          <div className="lab">Never say<ListInput value={b.wordsAvoid} onChange={(x) => set({ wordsAvoid: x })} placeholder="a word or phrase" /></div>
        </div>
      </Section>
      <Section pip="samples" title="Your posts and transcripts" hint={`${b.samples.length} saved`}><PostsInput value={b.samples} onChange={(x) => set({ samples: x })} placeholder={"Paste your posts, separated by a line of ---"} /></Section>
      <Section title="Posts you like" hint={`${b.likedPosts.length} saved`}><PostsInput value={b.likedPosts} onChange={(x) => set({ likedPosts: x })} placeholder="A post by someone else whose style you like" /></Section>
      <Section id="kit" pip="brand-kit" title="Brand kit">
        <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_16rem]">
          <KitFields kit={b.kit} onChange={(k) => set({ kit: k })} />
          <div><p className="tag mb-2">Preview</p><SlidePreview html={preview} w={SLIDE_SIZE["4:5"].w} h={SLIDE_SIZE["4:5"].h} label="Brand kit preview" /></div>
        </div>
      </Section>
    </div>
  );
}
