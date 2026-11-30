"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import type { DraftData, Slide, SlideLayout } from "@/db/schema";
import type { Kit } from "@/lib/brain";
import { PLATFORM_RULES } from "@/lib/brain";
import { api, fmtDate, KIND_LABEL, POST_TIMES, STATUS_LABEL, toLocalInput } from "@/lib/client";
import { documentHtml, quoteBody, slideBody, SLIDE_SIZE } from "@/lib/slides";
import PublishPanel from "./PublishPanel";
import { QuickAsk, usePipDone } from "./pip/AskPip";
import SlidePreview from "./SlidePreview";
import { Connect, Icon } from "./ui";

export type DraftRow = {
  id: string; ideaId: string | null; kind: string; title: string; body: string; data: DraftData; pillar: string; ideaType: string;
  status: string; scheduledAt: string | null; postedAt: string | null;
};

const TABS = [
  { id: "post", label: "Post", kinds: ["linkedin", "x", "thread", "instagram"] },
  { id: "carousel", label: "Carousel", kinds: ["carousel"] },
  { id: "video", label: "Video", kinds: ["script"] },
  { id: "clip", label: "Video post", kinds: ["video"] },
  { id: "avatar", label: "Avatar", kinds: [] },
  { id: "quote", label: "Quote card", kinds: ["quote"] },
];
const LAYOUTS: [SlideLayout, string][] = [["cover", "Cover hook"], ["tip", "Numbered tip"], ["beforeafter", "Before / after"], ["framework", "Framework"], ["quote", "Quote"], ["stat", "Stat (your number)"], ["cta", "CTA with your face"]];
const EDITS = ["shorter", "punchier hook", "add a personal story", "less salesy", "more casual", "remove hashtags"];

export default function DraftEditor({ draft: initial, siblings, kit, ai, avatar, videos }: {
  draft: DraftRow; siblings: { id: string; kind: string }[]; kit: Kit; ai: boolean;
  avatar: { consent: boolean; provider: boolean; planAllows: boolean }; videos: { id: string; name: string; status: string }[];
}) {
  const router = useRouter();
  const [d, setD] = useState(initial);
  const [tab, setTab] = useState(TABS.find((t) => t.kinds.includes(initial.kind))?.id ?? "post");
  const [saving, setSaving] = useState<"" | "saving" | "saved">("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // autosave text and slides
  function patch(p: Partial<DraftRow> & { slides?: Slide[]; quote?: DraftData["quote"]; aspect?: string }, now = false) {
    setD((x) => ({ ...x, ...p, data: { ...x.data, ...(p.slides ? { slides: p.slides } : {}), ...(p.quote ? { quote: p.quote } : {}), ...(p.aspect ? { aspect: p.aspect as "4:5" } : {}) } }));
    clearTimeout(timer.current);
    setSaving("saving");
    const send = async () => {
      try {
        const r = await api<{ draft: DraftRow }>(`/api/drafts/${d.id}`, { method: "PATCH", body: p });
        setD((x) => ({ ...x, data: { ...x.data, flags: r.draft.data.flags }, status: r.draft.status, scheduledAt: r.draft.scheduledAt, postedAt: r.draft.postedAt }));
        setSaving("saved");
      } catch (e) { setErr((e as Error).message); setSaving(""); }
    };
    if (now) void send(); else timer.current = setTimeout(send, 700);
  }

  async function openTab(id: string) {
    setErr("");
    const t = TABS.find((x) => x.id === id)!;
    if (t.kinds.includes(d.kind) || id === "avatar") { setTab(id); return; }
    const sib = siblings.find((s) => t.kinds.includes(s.kind));
    if (sib) { router.push(`/create/${sib.id}`); return; }
    setBusy("tab:" + id);
    try {
      const kind = t.kinds[0];
      const body = d.ideaId ? { kind, ideaId: d.ideaId } : { kind, idea: { title: d.title, hook: d.body.split("\n")[0], angle: d.body.slice(0, 600), type: d.ideaType, pillar: d.pillar }, ...(kind === "quote" ? { quote: { text: d.body.split("\n")[0] } } : {}) };
      const { id: nid } = await api<{ id: string }>("/api/drafts", { body });
      router.push(`/create/${nid}`);
    } catch (e) { setErr((e as Error).message); setBusy(""); }
  }

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Link href="/create" className="text-sm text-muted hover:text-text">← All drafts</Link>
        <span className="text-xs text-muted" role="status">{saving === "saving" ? "Saving…" : saving === "saved" ? "Saved" : ""}</span>
      </div>
      <input className="mb-4 w-full bg-transparent text-2xl font-semibold outline-none sm:text-3xl" value={d.title} aria-label="Title" onChange={(e) => patch({ title: e.target.value })} />

      <div role="tablist" className="no-scrollbar -mx-4 mb-6 flex gap-1 overflow-x-auto border-b border-line px-4">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => openTab(t.id)} disabled={busy.startsWith("tab:")}
            className={`whitespace-nowrap border-b-2 px-3 py-2.5 text-sm ${tab === t.id ? "border-accent text-text" : "border-transparent text-muted hover:text-text"}`}>
            {busy === "tab:" + t.id ? "Writing…" : t.label}
          </button>
        ))}
      </div>
      {err && <p className="note warn mb-4" role="alert">{err}</p>}

      <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
        <div className="min-w-0">
          {tab === "post" && <TextEditor d={d} patch={patch} ai={ai} setD={setD} kinds={TABS[0].kinds} siblings={siblings} onKind={(k) => openKind(k)} />}
          {tab === "video" && <ScriptEditor d={d} patch={patch} ai={ai} setD={setD} videos={videos} />}
          {tab === "clip" && <VideoPostEditor d={d} patch={patch} ai={ai} setD={setD} />}
          {tab === "carousel" && <CarouselEditor d={d} patch={patch} kit={kit} ai={ai} setD={setD} />}
          {tab === "quote" && <QuoteEditor d={d} patch={patch} kit={kit} />}
          {tab === "avatar" && <AvatarPanel avatar={avatar} draftId={d.kind === "script" ? d.id : siblings.find((s) => s.kind === "script")?.id} />}
        </div>
        {tab !== "avatar" && <Sidebar d={d} patch={patch} setD={setD} />}
      </div>
    </div>
  );

  async function openKind(kind: string) {
    if (kind === d.kind) return;
    const sib = siblings.find((s) => s.kind === kind);
    if (sib) { router.push(`/create/${sib.id}`); return; }
    setBusy("tab:post");
    try {
      const body = d.ideaId ? { kind, ideaId: d.ideaId } : { kind, idea: { title: d.title, hook: d.body.split("\n")[0], angle: d.body.slice(0, 600), type: d.ideaType, pillar: d.pillar } };
      const { id } = await api<{ id: string }>("/api/drafts", { body });
      router.push(`/create/${id}`);
    } catch (e) { setErr((e as Error).message); setBusy(""); }
  }
}

type EdProps = { d: DraftRow; patch: (p: Partial<DraftRow> & { slides?: Slide[]; quote?: DraftData["quote"]; aspect?: string }, now?: boolean) => void };

function Flags({ d }: { d: DraftRow }) {
  const flags = d.data.flags ?? [];
  if (!flags.length && !d.data.check?.soundsLikeThem) return null;
  return (
    <div className="mt-4 grid gap-2">
      {d.data.check?.soundsLikeThem && <p className="note"><span className="text-text">Voice check:</span> {d.data.check.soundsLikeThem}</p>}
      {flags.length > 0 && (
        <div className="note warn">
          <p className="mb-1.5 font-semibold text-text">Check before posting</p>
          <ul className="grid gap-1">{flags.map((f) => <li key={f}>— {f}</li>)}</ul>
        </div>
      )}
    </div>
  );
}

function PlainEdits({ d, ai, setD }: { d: DraftRow; ai: boolean; setD: React.Dispatch<React.SetStateAction<DraftRow>> }) {
  usePipDone(async (r) => {
    if (!["edit_draft", "approve", "schedule_draft", "post_now"].includes(r.intent)) return;
    try { const j = await api<{ draft: DraftRow }>(`/api/drafts/${d.id}`); setD(j.draft); } catch { /* keep what we have */ }
  });
  const chips = d.kind === "carousel" ? ["make slide 2 punchier", "add a slide with a real example", "shorter caption", "approve"]
    : d.kind === "script" ? ["shorter, 30 seconds", "stronger hook", "more conversational", "approve"]
    : d.kind === "video" ? ["shorter caption", "remove hashtags", "approve", "schedule it for tomorrow 9am"] : EDITS;
  return (
    <div className="mt-4">
      <p className="tag mb-2">Quick changes</p>
      <QuickAsk chips={chips} hint={ai ? "Or tell Pip anything: “open with the story about my first hire”" : "Or tell Pip: “remove hashtags”, “more line breaks”, “schedule it for tomorrow 9am”"} />
    </div>
  );
}

function TextEditor({ d, patch, ai, setD, kinds, onKind }: EdProps & { ai: boolean; setD: React.Dispatch<React.SetStateAction<DraftRow>>; kinds: string[]; siblings: { id: string; kind: string }[]; onKind: (k: string) => void }) {
  const rules = PLATFORM_RULES[d.kind] ?? PLATFORM_RULES.linkedin;
  const parts = d.kind === "thread" ? d.body.split(/\n-{3,}\n/) : [d.body];
  const over = parts.some((p) => p.length > rules.max);
  const swapHook = (h: string) => {
    const lines = d.body.split("\n");
    lines[0] = h;
    patch({ body: lines.join("\n") }, true);
  };
  return (
    <div>
      <div className="mb-3 flex flex-wrap gap-1.5">
        {kinds.map((k) => <button key={k} onClick={() => onKind(k)} className={`chip ${d.kind === k ? "chip-on" : "hover:text-text"}`}>{KIND_LABEL[k]}</button>)}
      </div>
      {d.data.writtenBy === "template" && (
        <p className="note mb-3">Template draft built from your own words. Fill in the [brackets].{!ai && " Connect AI to get a full draft in your voice."}</p>
      )}
      {(d.data.hooks?.length ?? 0) > 1 && (
        <div className="mb-3">
          <p className="tag mb-2">Hook options</p>
          <div className="grid gap-1.5">
            {d.data.hooks!.map((h, i) => (
              <button key={i} onClick={() => swapHook(h)} className={`rounded-xl border px-3 py-2 text-left text-sm ${d.body.startsWith(h) ? "border-accent" : "border-line hover:border-muted"}`}>{h}</button>
            ))}
          </div>
        </div>
      )}
      <textarea className="field min-h-[22rem] font-[450] leading-relaxed" value={d.body} aria-label="Post text" onChange={(e) => patch({ body: e.target.value })} />
      <div className="mt-1.5 flex justify-between text-xs text-muted">
        <span>{rules.rules.split(".")[0]}.</span>
        <span className={over ? "text-danger" : ""}>{d.kind === "thread" ? `${parts.length} posts` : `${d.body.length} / ${rules.max}`}</span>
      </div>
      <Flags d={d} />
      <PlainEdits d={d} ai={ai} setD={setD} />
    </div>
  );
}

function ScriptEditor({ d, patch, ai, setD, videos }: EdProps & { ai: boolean; setD: React.Dispatch<React.SetStateAction<DraftRow>>; videos: { id: string; name: string; status: string }[] }) {
  const words = d.body.split(/\s+/).filter((w) => w && !/^\[.*\]$/.test(w)).length;
  const secs = Math.round(words / 2.5);
  return (
    <div>
      <p className="mb-3 text-sm text-muted">A 30–60 second script: hook, body, call to action. About <span className="text-text">{secs}s</span> to read ({words} words).</p>
      <textarea className="field min-h-[18rem] text-lg leading-relaxed" value={d.body} aria-label="Script" onChange={(e) => patch({ body: e.target.value })} />
      <div className="mt-4 flex flex-wrap gap-2">
        <Link href={`/studio?draft=${d.id}`} className="btn btn-accent"><Icon name="studio" />Record this on the teleprompter</Link>
        <Link href={`/studio?draft=${d.id}&upload=1`} className="btn btn-ghost">Upload a recording instead</Link>
      </div>
      {videos.length > 0 && (
        <div className="mt-4 grid gap-2">
          <p className="tag">Videos from this script</p>
          {videos.map((v) => <Link key={v.id} href={`/videos/${v.id}`} className="flex items-center justify-between rounded-xl border border-line px-3 py-2 text-sm hover:border-muted">{v.name}<span className="chip">{v.status}</span></Link>)}
        </div>
      )}
      <Flags d={d} />
      <PlainEdits d={d} ai={ai} setD={setD} />
    </div>
  );
}

const CAPTION_MAX: [string, number][] = [["Instagram / TikTok", 2200], ["LinkedIn", 3000], ["YouTube description", 5000]];

/** A clip from the video editor, posted as itself: the video in each format, and its caption. */
function VideoPostEditor({ d, patch, ai, setD }: EdProps & { ai: boolean; setD: React.Dispatch<React.SetStateAction<DraftRow>> }) {
  const [p, setP] = useState<{ name: string; aspect: string; formats: Record<string, string> } | null>(null);
  const [view, setView] = useState("");
  const file = `clip_${String(d.data.clip ?? 1).padStart(2, "0")}.mp4`;
  useEffect(() => {
    if (!d.data.projectId) return;
    api<{ project: { name: string; aspect: string; formats: Record<string, string> } }>(`/api/projects/${d.data.projectId}`).then((j) => setP(j.project)).catch(() => setP(null));
  }, [d.data.projectId]);
  if (!d.data.projectId) return <p className="note">This post has no video attached.</p>;
  const formats = p ? [p.aspect, ...Object.entries(p.formats).filter(([, s]) => s === "done").map(([a]) => a)] : [];
  const a = view || p?.aspect || "";
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center gap-2">
        {formats.map((f) => <button key={f} className={`chip ${a === f ? "chip-on" : "hover:text-text"}`} onClick={() => setView(f)}>{f}</button>)}
        <Link href={`/videos/${d.data.projectId}`} className="ml-auto text-xs text-muted underline-offset-4 hover:text-text hover:underline">Edit the video</Link>
      </div>
      <div className="grid place-items-center rounded-2xl border border-line bg-black p-2">
        {a && <video key={a} src={`/api/files/${d.data.projectId}/${file}?aspect=${encodeURIComponent(a)}`} controls playsInline className="max-h-[56vh] w-auto max-w-full rounded-lg" />}
      </div>
      <p className="text-xs text-muted">Each account gets the shape that suits it: 9:16 for Reels, Shorts and TikTok, 4:5 for the LinkedIn and Instagram feed, when those formats exist.</p>
      <label className="lab">Caption
        <textarea className="field min-h-40 leading-relaxed" value={d.body} onChange={(e) => patch({ body: e.target.value })} />
      </label>
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted">{CAPTION_MAX.map(([l, m]) => <span key={l} className={d.body.length > m ? "text-danger" : ""}>{l}: {d.body.length}/{m}</span>)}
        <span className={d.title.length > 100 ? "text-danger" : ""}>YouTube title (the heading above): {d.title.length}/100</span></p>
      <Flags d={d} />
      <PlainEdits d={d} ai={ai} setD={setD} />
    </div>
  );
}

function useHeadshotUrls(kit: Kit) {
  return { headshot: kit.headshot ? `/api/media/${kit.headshot}` : undefined, logo: kit.logo ? `/api/media/${kit.logo}` : undefined };
}

function CarouselEditor({ d, patch, kit, ai, setD }: EdProps & { kit: Kit; ai: boolean; setD: React.Dispatch<React.SetStateAction<DraftRow>> }) {
  const slides = d.data.slides ?? [];
  const aspect = d.data.aspect ?? "4:5";
  const { w, h } = SLIDE_SIZE[aspect];
  const o = { ...useHeadshotUrls(kit), aspect };
  const [sel, setSel] = useState(0);
  const [drag, setDrag] = useState<number | null>(null);
  const cur = slides[Math.min(sel, slides.length - 1)];
  const html = useMemo(() => (cur ? documentHtml([slideBody(cur, sel, slides.length, kit, o)], kit, aspect) : ""), // eslint-disable-line react-hooks/exhaustive-deps
    [cur, sel, slides.length, kit, aspect, o.headshot, o.logo]);
  const set = (next: Slide[]) => patch({ slides: next });
  const upd = (i: number, p: Partial<Slide>) => set(slides.map((s, j) => (j === i ? { ...s, ...p } : s)));
  const move = (from: number, to: number) => {
    if (from === to || to < 0 || to >= slides.length) return;
    const next = [...slides];
    const [x] = next.splice(from, 1);
    next.splice(to, 0, x);
    set(next);
    setSel(to);
  };
  return (
    <div className="grid gap-5 xl:grid-cols-[1fr_1fr]">
      <div className="grid content-start gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="tag">Size</span>
          {(["4:5", "1:1"] as const).map((a) => <button key={a} className={`chip ${aspect === a ? "chip-on" : ""}`} onClick={() => patch({ aspect: a }, true)}>{a}</button>)}
          <span className="ml-auto text-xs text-muted">{slides.length} slides</span>
        </div>
        <ol className="grid gap-1.5">
          {slides.map((s, i) => (
            <li key={i} draggable onDragStart={() => setDrag(i)} onDragOver={(e) => e.preventDefault()} onDrop={() => { if (drag !== null) move(drag, i); setDrag(null); }}
              className={`flex items-center gap-2 rounded-xl border px-2 py-2 text-sm ${sel === i ? "border-accent" : "border-line"}`}>
              <span className="cursor-grab text-muted" aria-hidden><Icon name="drag" className="h-4 w-4" /></span>
              <button className="min-w-0 flex-1 truncate text-left" onClick={() => setSel(i)}>{i + 1}. {s.title || "(empty)"}</button>
              <button className="px-1 text-muted hover:text-text" aria-label="Move up" onClick={() => move(i, i - 1)}>↑</button>
              <button className="px-1 text-muted hover:text-text" aria-label="Move down" onClick={() => move(i, i + 1)}>↓</button>
              <button className="px-1 text-muted hover:text-danger" aria-label="Delete slide" onClick={() => { set(slides.filter((_, j) => j !== i)); setSel(Math.max(0, i - 1)); }}>×</button>
            </li>
          ))}
        </ol>
        <button className="btn btn-ghost btn-sm w-fit" disabled={slides.length >= 12} onClick={() => { set([...slides.slice(0, -1), { layout: "tip", kicker: String(slides.length - 1).padStart(2, "0"), title: "New point", body: "" }, ...slides.slice(-1)]); setSel(slides.length - 1); }}>+ Add slide</button>
        {cur && (
          <div className="card grid gap-3 p-4">
            <label className="lab">Layout
              <select className="field" value={cur.layout} onChange={(e) => upd(sel, { layout: e.target.value as SlideLayout })}>
                {LAYOUTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
            </label>
            <label className="lab">Small label<input className="field" value={cur.kicker ?? ""} onChange={(e) => upd(sel, { kicker: e.target.value })} /></label>
            <label className="lab">{cur.layout === "stat" ? "The number (only one you can back up)" : "Title"} <span className="text-xs">Wrap a word in **stars** to colour it.</span>
              <textarea className="field min-h-20" value={cur.title} onChange={(e) => upd(sel, { title: e.target.value })} />
            </label>
            <label className="lab">{cur.layout === "beforeafter" ? "Before: … || After: …" : cur.layout === "framework" ? "Steps, separated by ||" : "Text"}
              <textarea className="field min-h-24" value={cur.body} onChange={(e) => upd(sel, { body: e.target.value })} />
            </label>
          </div>
        )}
        <label className="lab">Caption to post with it<textarea className="field min-h-28" value={d.body} onChange={(e) => patch({ body: e.target.value })} /></label>
        <PlainEdits d={d} ai={ai} setD={setD} />
      </div>
      <div className="grid content-start gap-3">
        {cur ? <SlidePreview html={html} w={w} h={h} label={`Slide ${sel + 1} preview`} /> : <p className="note">Add a slide to start.</p>}
        <div className="flex justify-between">
          <button className="btn btn-ghost btn-sm" disabled={sel === 0} onClick={() => setSel(sel - 1)}>← Prev</button>
          <span className="text-sm text-muted">{sel + 1} / {slides.length}</span>
          <button className="btn btn-ghost btn-sm" disabled={sel >= slides.length - 1} onClick={() => setSel(sel + 1)}>Next →</button>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <a className="btn" href={`/api/drafts/${d.id}/export?format=pdf`}><Icon name="download" />PDF for LinkedIn</a>
          <a data-pip="export" className="btn btn-ghost" href={`/api/drafts/${d.id}/export?format=zip`}><Icon name="download" />PNGs for Instagram</a>
        </div>
        <p className="text-xs text-muted">Exports render the same HTML in a headless browser, so they match this preview.</p>
      </div>
    </div>
  );
}

function QuoteEditor({ d, patch, kit }: EdProps & { kit: Kit }) {
  const q = d.data.quote ?? { text: d.body, layout: "headshot" as const };
  const aspect = d.data.aspect ?? "4:5";
  const { w, h } = SLIDE_SIZE[aspect];
  const o = { ...useHeadshotUrls(kit), aspect };
  const html = useMemo(() => documentHtml([quoteBody(q, kit, o)], kit, aspect), [q, kit, aspect, o.headshot]); // eslint-disable-line react-hooks/exhaustive-deps
  const [lines, setLines] = useState<string[]>([]);
  const [src, setSrc] = useState("");
  const [err, setErr] = useState("");
  async function pull() {
    setErr("");
    try { setLines((await api<{ lines: string[] }>("/api/quotes", { body: { text: src } })).lines); } catch (e) { setErr((e as Error).message); }
  }
  const set = (p: Partial<typeof q>) => patch({ quote: { ...q, ...p }, body: p.text ?? q.text });
  return (
    <div className="grid gap-5 xl:grid-cols-2">
      <div className="grid content-start gap-3">
        <label className="lab">The line<textarea className="field min-h-28 text-lg" value={q.text} onChange={(e) => set({ text: e.target.value })} /></label>
        <label className="lab">Attribution<input className="field" placeholder={[kit.name, kit.title].filter(Boolean).join(", ")} value={q.attribution ?? ""} onChange={(e) => set({ attribution: e.target.value })} /></label>
        <div className="flex flex-wrap gap-2">
          <span className="tag self-center">Layout</span>
          <button className={`chip ${q.layout !== "bigidea" ? "chip-on" : ""}`} onClick={() => set({ layout: "headshot" })}>Quote + headshot</button>
          <button className={`chip ${q.layout === "bigidea" ? "chip-on" : ""}`} onClick={() => set({ layout: "bigidea" })}>One big idea</button>
          {(["4:5", "1:1"] as const).map((a) => <button key={a} className={`chip ${aspect === a ? "chip-on" : ""}`} onClick={() => patch({ aspect: a }, true)}>{a}</button>)}
        </div>
        <div className="card grid gap-2 p-4">
          <p className="tag">Pull the best line from any text</p>
          <textarea className="field min-h-24" placeholder="Paste a post, a newsletter or a transcript" value={src} onChange={(e) => setSrc(e.target.value)} />
          <button className="btn btn-ghost btn-sm w-fit" onClick={pull} disabled={src.length < 30}>Find quotable lines</button>
          {err && <p className="text-sm text-danger">{err}</p>}
          {lines.map((l) => <button key={l} className="rounded-xl border border-line px-3 py-2 text-left text-sm hover:border-accent" onClick={() => set({ text: l })}>{l}</button>)}
        </div>
      </div>
      <div className="grid content-start gap-3">
        <SlidePreview html={html} w={w} h={h} label="Quote card preview" />
        <a data-pip="export" className="btn" href={`/api/drafts/${d.id}/export?format=png`}><Icon name="download" />Download PNG</a>
      </div>
    </div>
  );
}

function AvatarPanel({ avatar, draftId }: { avatar: { consent: boolean; provider: boolean; planAllows: boolean }; draftId?: string }) {
  const [consent, setConsent] = useState(avatar.consent);
  const [checked, setChecked] = useState(false);
  async function give() {
    await api("/api/brain", { method: "PUT", body: { consentAvatar: true } });
    setConsent(true);
  }
  return (
    <div className="grid max-w-2xl gap-4">
      <p className="text-muted">For weeks you can&apos;t record: your own AI avatar reads the script. Only your likeness, only with your consent, always labelled as AI-generated.</p>
      <div className="card p-5">
        <p className="tag mb-3">1 · Consent</p>
        {consent ? <p className="text-sm"><Icon name="check" className="mr-1 inline h-4 w-4 text-accent" />Consent recorded. You can withdraw it in Settings.</p> : (
          <div className="grid gap-3">
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1 h-4 w-4 accent-[var(--accent)]" checked={checked} onChange={(e) => setChecked(e.target.checked)} />
              I confirm the face and voice used for my avatar are my own, I consent to creating an AI avatar of myself, and I understand every avatar video will be labelled as AI-generated.
            </label>
            <button className="btn btn-sm w-fit" disabled={!checked} onClick={give}>Record my consent</button>
          </div>
        )}
      </div>
      <div className="card p-5">
        <p className="tag mb-3">2 · Identity check and training video</p>
        <p className="text-sm text-muted">A 2-minute video of you reading a consent statement, checked against your headshot. Runs inside the avatar provider&apos;s verification flow.</p>
      </div>
      <div className="card p-5">
        <p className="tag mb-3">3 · Generate</p>
        {!avatar.planAllows && <p className="mb-3 text-sm text-muted">Avatar videos are on the Pro + Avatar plan.</p>}
        <Connect what="an avatar provider (HeyGen, Synthesia or D-ID)">
          The provider integration is the next build step (section 3.7). It needs a provider account and API key, which haven&apos;t been set up. Until then, record the script yourself{draftId ? <> on the <Link className="underline" href={`/studio?draft=${draftId}`}>teleprompter</Link></> : ""}.
        </Connect>
      </div>
    </div>
  );
}

function Sidebar({ d, patch, setD }: EdProps & { setD: React.Dispatch<React.SetStateAction<DraftRow>> }) {
  const router = useRouter();
  const kind = d.kind;
  const t = POST_TIMES[kind] ?? POST_TIMES.linkedin;
  const suggestion = useMemo(() => {
    const now = new Date();
    for (let i = 1; i <= 14; i++) {
      const x = new Date(now);
      x.setDate(now.getDate() + i);
      x.setHours(t.hour, 0, 0, 0);
      if (t.days.includes(x.getDay())) return x;
    }
    return now;
  }, [t]);
  const [when, setWhen] = useState(d.scheduledAt ? toLocalInput(new Date(d.scheduledAt)) : toLocalInput(suggestion));
  const [copied, setCopied] = useState(false);
  const [m, setM] = useState({ impressions: d.data.metrics?.impressions ?? "", likes: d.data.metrics?.likes ?? "", comments: d.data.metrics?.comments ?? "", shares: d.data.metrics?.shares ?? "" });
  useEffect(() => { if (d.scheduledAt) setWhen(toLocalInput(new Date(d.scheduledAt))); }, [d.scheduledAt]);

  const copy = async () => {
    await navigator.clipboard.writeText(d.kind === "thread" ? d.body.split(/\n-{3,}\n/).join("\n\n") : d.body);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };
  const del = async () => {
    if (!confirm("Delete this draft? This can't be undone.")) return;
    await api(`/api/drafts/${d.id}`, { method: "DELETE" });
    router.push("/create");
  };
  return (
    <aside className="grid content-start gap-3">
      <div className="card grid gap-3 p-4">
        <div className="flex items-center justify-between"><span className="tag">Status</span><span className={`chip ${d.status !== "draft" ? "chip-on" : ""}`}>{STATUS_LABEL[d.status]}</span></div>
        {d.status === "draft" && <button data-pip="approve" className="btn btn-accent" onClick={() => patch({ status: "approved" }, true)}><Icon name="check" />Approve</button>}
        {d.status !== "posted" && (
          <>
            <label className="lab" data-pip="schedule-draft">Schedule for<input type="datetime-local" className="field" value={when} onChange={(e) => setWhen(e.target.value)} /></label>
            <p className="text-xs text-muted" suppressHydrationWarning>Suggested: {fmtDate(suggestion, true)}. {t.why}.</p>
            <button className="btn btn-ghost" onClick={() => patch({ scheduledAt: new Date(when).toISOString() } as Partial<DraftRow>, true)}>
              <span suppressHydrationWarning>{d.scheduledAt ? `Move to ${fmtDate(new Date(when), true)}` : "Schedule"}</span>
            </button>
          </>
        )}
        {d.scheduledAt && d.status !== "posted" && <p className="text-xs text-muted" suppressHydrationWarning>Scheduled for {fmtDate(d.scheduledAt, true)}</p>}
      </div>
      <div className="card grid gap-2 p-4">
        <p className="tag" data-pip="publish">Publish</p>
        <PublishPanel d={d} onChange={(p) => setD((x) => ({ ...x, ...(p.status ? { status: p.status } : {}), ...(p.postedAt ? { postedAt: p.postedAt } : {}), data: { ...x.data, ...p.data } }))} />
        <p className="mt-1 text-xs text-muted">Or post it yourself:</p>
        <button className="btn btn-ghost" onClick={copy}><Icon name="copy" />{copied ? "Copied" : kind === "carousel" ? "Copy caption" : "Copy text"}</button>
        {kind === "carousel" && <a className="btn btn-ghost" href={`/api/drafts/${d.id}/export?format=pdf`}><Icon name="download" />Download PDF</a>}
        {kind === "quote" && <a className="btn btn-ghost" href={`/api/drafts/${d.id}/export?format=png`}><Icon name="download" />Download PNG</a>}
        <div className="flex flex-wrap gap-1.5 text-xs">
          <a className="chip hover:text-text" target="_blank" rel="noreferrer" href="https://www.linkedin.com/feed/?shareActive=true">Open LinkedIn</a>
          <a className="chip hover:text-text" target="_blank" rel="noreferrer" href={`https://x.com/intent/post?text=${encodeURIComponent(d.body.slice(0, 280))}`}>Open X</a>
        </div>
        {d.status !== "posted" ? <button className="btn" onClick={() => patch({ status: "posted" }, true)}>Mark as posted</button>
          : <p className="text-sm" suppressHydrationWarning>Posted {fmtDate(d.postedAt)}.</p>}
      </div>
      {d.status === "posted" && (
        <form className="card grid gap-2 p-4" onSubmit={(e) => { e.preventDefault(); patch({ metrics: m } as unknown as Partial<DraftRow>, true); }}>
          <p className="tag">How did it do?</p>
          {d.data.publish?.postId ? (
            <p className="text-xs text-muted">{d.data.metrics?.source === "zernio" ? `Pulled from the platforms ${fmtDate(d.data.metrics.enteredAt, true)}. Refreshed every 6 hours for 30 days.` : "Results come in automatically a few hours after posting."}{" "}
              <button type="button" className="underline" onClick={async () => { const r = await api<{ metrics: DraftData["metrics"] | null }>(`/api/drafts/${d.id}/publish`, { body: { action: "analytics" } }); if (r.metrics) { setD((x) => ({ ...x, data: { ...x.data, metrics: r.metrics! } })); setM({ impressions: r.metrics.impressions ?? "", likes: r.metrics.likes ?? "", comments: r.metrics.comments ?? "", shares: r.metrics.shares ?? "" }); } }}>Refresh now</button></p>
          ) : <p className="text-xs text-muted">Enter the numbers from the platform. They feed next week&apos;s ideas.</p>}
          <div className="grid grid-cols-2 gap-2">
            {(["impressions", "likes", "comments", "shares"] as const).map((k) => (
              <label key={k} className="lab capitalize">{k}<input inputMode="numeric" className="field" value={m[k]} onChange={(e) => setM({ ...m, [k]: e.target.value.replace(/\D/g, "") })} /></label>
            ))}
          </div>
          <button className="btn btn-ghost btn-sm">Save results</button>
        </form>
      )}
      <button className="text-left text-xs text-muted hover:text-danger" onClick={del}>Delete draft</button>
    </aside>
  );
}
