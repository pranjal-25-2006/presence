"use client";
import { useRef, useState } from "react";
import type { BrainData, Kit } from "@/lib/brain";
import { MAX_UPLOAD_BYTES, shrinkImage } from "@/lib/client";

export type Patch = Omit<Partial<BrainData>, "kit"> & { kit?: Partial<Kit> };

/** A list of short items: type, press Enter to add. */
export function ListInput({ value, onChange, placeholder, max = 30, multiline = false }: {
  value: string[]; onChange: (v: string[]) => void; placeholder: string; max?: number; multiline?: boolean;
}) {
  const [draft, setDraft] = useState("");
  const add = () => {
    const v = draft.trim();
    if (!v || value.length >= max) return;
    onChange([...value, v]);
    setDraft("");
  };
  return (
    <div className="grid gap-2">
      {value.length > 0 && (
        <ul className="grid gap-1.5">
          {value.map((x, i) => (
            <li key={i} className="flex items-start gap-2 rounded-xl border border-line bg-surface-2 px-3 py-2 text-sm">
              <span className="flex-1 whitespace-pre-wrap">{x}</span>
              <button type="button" className="text-muted hover:text-text" aria-label={`Remove ${x.slice(0, 30)}`} onClick={() => onChange(value.filter((_, j) => j !== i))}>×</button>
            </li>
          ))}
        </ul>
      )}
      {value.length < max && (
        <div className="flex gap-2">
          {multiline ? (
            <textarea className="field min-h-24" value={draft} placeholder={placeholder} onChange={(e) => setDraft(e.target.value)} />
          ) : (
            <input className="field" value={draft} placeholder={placeholder} onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} />
          )}
          <button type="button" className="btn btn-ghost btn-sm self-start !py-[.7rem]" onClick={add} disabled={!draft.trim()}>Add</button>
        </div>
      )}
    </div>
  );
}

export function splitPosts(text: string) {
  return text.split(/\n\s*-{3,}\s*\n|\n{3,}/).map((s) => s.trim()).filter((s) => s.length > 20);
}

/** Paste many posts at once, separated by a line with --- (or two blank lines). */
export function PostsInput({ value, onChange, placeholder }: { value: string[]; onChange: (v: string[]) => void; placeholder: string }) {
  const [text, setText] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <div className="grid gap-2">
      <textarea className="field min-h-40" value={text} onChange={(e) => setText(e.target.value)} placeholder={placeholder} />
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn btn-ghost btn-sm" disabled={!text.trim()} onClick={() => { onChange([...value, ...splitPosts(text)].slice(0, 30)); setText(""); }}>
          Add {splitPosts(text).length || ""} post{splitPosts(text).length === 1 ? "" : "s"}
        </button>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => fileRef.current?.click()}>Upload a transcript (.txt, .srt, .vtt)</button>
        <input ref={fileRef} type="file" accept=".txt,.srt,.vtt,.md" hidden onChange={async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          const raw = await f.text();
          // strip subtitle timing lines
          const clean = raw.replace(/^\d+\s*$/gm, "").replace(/^[\d:.,]+\s*-->.*$/gm, "").replace(/^WEBVTT.*$/m, "").replace(/\n{2,}/g, "\n").trim();
          onChange([...value, clean.slice(0, 12000)].slice(0, 30));
          e.target.value = "";
        }} />
        <span className="text-xs text-muted">{value.length} saved</span>
      </div>
      {value.length > 0 && (
        <ul className="grid max-h-64 gap-1.5 overflow-auto">
          {value.map((x, i) => (
            <li key={i} className="flex items-start gap-2 rounded-xl border border-line bg-surface-2 px-3 py-2 text-xs text-muted">
              <span className="line-clamp-2 flex-1">{x}</span>
              <button type="button" className="hover:text-text" aria-label="Remove" onClick={() => onChange(value.filter((_, j) => j !== i))}>×</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export async function uploadImage(kind: "headshot" | "logo", original: File): Promise<string> {
  const file = await shrinkImage(original);
  if (file.size > MAX_UPLOAD_BYTES) throw new Error("That image is too big. Use one under 4 MB.");
  const r = await fetch(`/api/brain/media?kind=${kind}`, { method: "PUT", headers: { "Content-Type": file.type }, body: file });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || (r.status === 413 ? "That image is too big. Use one under 4 MB." : "The upload didn't go through. Try again."));
  return j.name as string;
}

export function KitFields({ kit, onChange }: { kit: Kit; onChange: (k: Partial<Kit>) => void }) {
  const [err, setErr] = useState("");
  const pick = (kind: "headshot" | "logo") => async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setErr("");
    try { onChange({ [kind]: await uploadImage(kind, f) }); } catch (x) { setErr(x instanceof Error ? x.message : "Upload failed"); }
  };
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <label className="lab">Name on your content<input className="field" value={kit.name} onChange={(e) => onChange({ name: e.target.value })} /></label>
      <label className="lab">Title (lower-third)<input className="field" value={kit.title} placeholder="Founder, Acme" onChange={(e) => onChange({ title: e.target.value })} /></label>
      <label className="lab">Handle<input className="field" value={kit.handle} placeholder="@you" onChange={(e) => onChange({ handle: e.target.value })} /></label>
      <label className="lab">Call to action<input className="field" value={kit.cta} onChange={(e) => onChange({ cta: e.target.value })} /></label>
      <div className="lab" data-pip="headshot">Headshot
        <div className="flex items-center gap-3">
          {kit.headshot ? <img src={`/api/media/${kit.headshot}`} alt="Your headshot" className="h-14 w-14 rounded-full border-2 border-accent object-cover" />
            : <span className="grid h-14 w-14 place-items-center rounded-full border border-dashed border-line text-xs">none</span>}
          <label className="btn btn-ghost btn-sm cursor-pointer">Upload<input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={pick("headshot")} /></label>
        </div>
      </div>
      <div className="lab">Logo (optional)
        <div className="flex items-center gap-3">
          {kit.logo ? <img src={`/api/media/${kit.logo}`} alt="Your logo" className="h-10 max-w-28 object-contain" /> : <span className="text-xs">none</span>}
          <label className="btn btn-ghost btn-sm cursor-pointer">Upload<input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden onChange={pick("logo")} /></label>
        </div>
      </div>
      <label className="lab">Accent colour
        <span className="flex items-center gap-2"><input type="color" className="h-11 w-14 cursor-pointer rounded-lg border border-line bg-bg" value={kit.accent} onChange={(e) => onChange({ accent: e.target.value })} />
          <input className="field" value={kit.accent} onChange={(e) => /^#[0-9a-f]{0,6}$/i.test(e.target.value) && onChange({ accent: e.target.value })} /></span>
      </label>
      <label className="lab">Background
        <span className="flex items-center gap-2"><input type="color" className="h-11 w-14 cursor-pointer rounded-lg border border-line bg-bg" value={kit.background} onChange={(e) => onChange({ background: e.target.value })} />
          <input className="field" value={kit.background} onChange={(e) => /^#[0-9a-f]{0,6}$/i.test(e.target.value) && onChange({ background: e.target.value })} /></span>
      </label>
      <label className="lab">Headline font
        <select className="field" value={kit.font} onChange={(e) => onChange({ font: e.target.value as Kit["font"] })}>
          <option value="condensed">Bold condensed</option><option value="serif">Editorial serif</option><option value="sans">Clean sans</option>
        </select>
      </label>
      <label className="lab">Video caption style
        <select className="field" value={kit.captionStyle} onChange={(e) => onChange({ captionStyle: e.target.value as Kit["captionStyle"] })}>
          <option value="karaoke">Karaoke (word lights up)</option><option value="bold_pop">Bold pop</option><option value="hormozi">Punch</option>
          <option value="boxed">Boxed</option><option value="minimal">Minimal</option>
        </select>
      </label>
      <fieldset className="grid gap-2 sm:col-span-2">
        <legend className="mb-2 text-sm text-muted">On every video</legend>
        {([["lowerThird", "Name + title lower-third"], ["intro", "Intro brand card (1 second)"], ["outro", "Outro card with your CTA"]] as const).map(([k, label]) => (
          <label key={k} className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={kit[k]} onChange={(e) => onChange({ [k]: e.target.checked })} className="h-4 w-4 accent-[var(--accent)]" />{label}
          </label>
        ))}
      </fieldset>
      {err && <p className="text-sm text-danger sm:col-span-2" role="alert">{err}</p>}
    </div>
  );
}

export async function saveBrainPatch(patch: Patch) {
  const r = await fetch("/api/brain", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || "Could not save");
  return j as { brain: BrainData; score: { score: number; missing: string[] } };
}
