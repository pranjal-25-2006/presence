"use client";
// The edit composer: one box, like the agent editors (Vizard, Cardboard). Drop footage in, say what you
// want, set the few things that matter from the pills along the bottom, press Edit.
import { Iconify } from "@/lib/icons";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { LOOK_LABEL, MUSIC_LABEL, STYLE_LABEL, TRANSITIONS, TRANSITION_LABEL, type VideoPlan } from "@/lib/videoPlan";
import { TEMPLATES, type EditTemplate } from "@/lib/editTemplates";

export const FORMATS = [["9:16", "Reels · Shorts · TikTok"], ["4:5", "LinkedIn · Instagram feed"], ["1:1", "Square"], ["16:9", "YouTube"]] as const;
const LENGTHS: [number | undefined, string][] = [[undefined, "Auto"], [15, "15s"], [30, "30s"], [45, "45s"], [60, "60s"], [90, "90s"], [180, "3 min"]];
const GROUPS = ["Talking", "Clips", "Marketing", "Story"] as const;
const EXAMPLES = [
  "Turn my podcast into 5 clips under 60 seconds with karaoke captions",
  "Energetic reel under 40 seconds, hook: Stop hiring fast",
  "Product promo for Loopwork, offer: 20% off, cta: Try it free",
  "Calm LinkedIn video, boxed captions, no emojis, film look",
  "Cut the ums, add punch-in zooms and clean up the audio",
];

/** A small popover menu that closes on outside click or Escape. */
function Menu({ label, icon, set = true, children, wide, right, title }: { label: ReactNode; icon?: string; set?: boolean; children: (close: () => void) => ReactNode; wide?: boolean; right?: boolean; title: string }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [open]);
  return (
    <div className="relative" ref={box}>
      <button type="button" className={icon ? `c-pill ${set ? "is-set" : ""}` : "c-icon"} aria-haspopup="true" aria-expanded={open} title={title} aria-label={title} onClick={() => setOpen((o) => !o)}>
        {icon && <Iconify icon={icon} />}{icon ? <span className="c-pill-text">{label}</span> : label}
        {icon && <Iconify icon="solar:alt-arrow-down-linear" className="caret-d" />}
      </button>
      {open && <div className={`c-menu ${wide ? "is-wide" : ""} ${right ? "is-right" : ""}`} role="menu">{children(() => setOpen(false))}</div>}
    </div>
  );
}

function Item({ on, onClick, children, icon }: { on?: boolean; onClick: () => void; children: ReactNode; icon?: string }) {
  return (
    <button type="button" role="menuitemradio" aria-checked={!!on} className="c-item" onClick={onClick}>
      {icon && <Iconify icon={icon} className="c-ic" />}<span className="min-w-0">{children}</span><Iconify icon="solar:check-read-linear" className="c-check h-4 w-4" />
    </button>
  );
}

function FileTile({ file, onRemove, reference }: { file: File; onRemove: () => void; reference?: boolean }) {
  const [url, setUrl] = useState("");
  useEffect(() => { const u = URL.createObjectURL(file); setUrl(u); return () => URL.revokeObjectURL(u); }, [file]);
  const mb = file.size / 1048576;
  return (
    <div className={`c-file ${reference ? "is-ref" : ""}`}>
      {url ? <video src={`${url}#t=0.5`} muted playsInline preload="metadata" aria-hidden /> : <span className="c-thumb" />}
      <span className="min-w-0"><b title={file.name}>{file.name}</b><small>{reference ? "Reference · style to copy" : mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${mb.toFixed(mb < 10 ? 1 : 0)} MB`}</small></span>
      <button type="button" className="c-x" onClick={onRemove} aria-label={`Remove ${file.name}`}>✕</button>
    </div>
  );
}

/** Cycles example prompts through the placeholder, typed out, while the box is empty. */
function useTypedPlaceholder(active: boolean, first: string) {
  const [text, setText] = useState(first);
  useEffect(() => {
    if (!active || window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setText(first); return; }
    let i = 0, n = 0, dir = 1, wait = 0;
    const id = setInterval(() => {
      if (wait > 0) { wait--; return; }
      const s = EXAMPLES[i % EXAMPLES.length];
      n += dir;
      if (n >= s.length) { dir = -1; wait = 40; }
      if (n <= 0) { dir = 1; i++; wait = 4; }
      setText(s.slice(0, Math.max(0, n)));
    }, 38);
    return () => clearInterval(id);
  }, [active, first]);
  return text;
}

export default function EditComposer(p: {
  tpl: EditTemplate; auto: boolean; onPick: (t: EditTemplate | null) => void;
  brief: string; setBrief: (s: string) => void;
  plan: VideoPlan; setPlan: (x: Partial<VideoPlan>) => void;
  formats: string[]; setFormats: (f: string[]) => void;
  files: File[]; setFiles: (f: File[]) => void;
  reference: File | null; setReference: (f: File | null) => void;
  /** Send: edits the video in the box, or asks for one first. Works from the button and from Enter. */
  onSend: () => void; ready: boolean; hint: string;
  onRecord: (() => void) | null;
  /** Shown after Send with no video yet: the two ways to add one, right in the box. */
  askVideo: boolean;
  progress: number | null; status: string; thinking: boolean;
}) {
  const { tpl, plan } = p;
  const pick = useRef<HTMLInputElement>(null);
  const pickRef = useRef<HTMLInputElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const [drag, setDrag] = useState(false);
  const many = tpl.input === "many";
  const speech = tpl.kind === "talking_pro" || tpl.kind === "clips" || tpl.kind === "ugc";
  const placeholder = useTypedPlaceholder(!p.brief, "Describe the edit you want…");
  const busy = p.progress !== null;
  const link = /\bhttps?:\/\/\S+/.test(p.brief);

  function add(list: FileList | File[] | null) {
    const vids = Array.from(list ?? []).filter((f) => f.type.startsWith("video/") || /\.(mp4|mov|webm|mkv|m4v)$/i.test(f.name));
    if (!vids.length) return;
    p.setFiles(many ? [...p.files, ...vids].slice(0, 12) : [vids[0]]);
  }
  const fmtLabel = p.formats.length ? p.formats.join(" · ") : "No format";
  const len = plan.targetSeconds ? (LENGTHS.find(([s]) => s === plan.targetSeconds)?.[1] ?? `${plan.targetSeconds}s`) : "Auto length";

  return (
    <div data-pip="composer" className={`composer ${drag ? "is-drop" : ""}`}
      onDragEnter={(e) => { if (e.dataTransfer.types.includes("Files")) { e.preventDefault(); setDrag(true); } }}
      onDragOver={(e) => { if (e.dataTransfer.types.includes("Files")) e.preventDefault(); }}
      onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrag(false); }}
      onDrop={(e) => { e.preventDefault(); setDrag(false); add(e.dataTransfer.files); }}>
      {drag && <div className="composer-drop"><span className="flex items-center gap-2"><Iconify icon="solar:cloud-upload-linear" className="h-5 w-5" />Drop {many ? "your clips" : "your video"} here</span></div>}

      {(p.files.length > 0 || p.reference) && (
        <div className="c-att">
          {p.files.map((f, i) => <FileTile key={`${f.name}-${i}`} file={f} onRemove={() => p.setFiles(p.files.filter((_, k) => k !== i))} />)}
          {p.reference && <FileTile file={p.reference} reference onRemove={() => p.setReference(null)} />}
        </div>
      )}

      <textarea ref={area} rows={3} value={p.brief} placeholder={placeholder} aria-label="Describe the edit you want" disabled={busy}
        onChange={(e) => { p.setBrief(e.target.value); e.target.style.height = "auto"; e.target.style.height = `${Math.min(224, Math.max(74, e.target.scrollHeight))}px`; }}
        enterKeyHint="send"
        onKeyDown={(e) => {
          // Enter sends (the phone keyboard's Send key too); Shift+Enter adds a line
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); if (!busy) p.onSend(); }
        }} />
      {link && <p className="mx-2 mb-1 text-xs text-[var(--accent-2)]">Links can&apos;t be imported yet. Download the video and drop the file in this box.</p>}
      {p.askVideo && p.files.length === 0 && !busy && (
        <div className="c-ask" role="group" aria-label="Add your video">
          <p className="text-sm">Now add the video {many ? "clips " : ""}you want edited.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-sm btn-accent" onClick={() => pick.current?.click()}><Iconify icon="solar:gallery-add-linear" className="h-4 w-4" />{many ? "Pick clips from my phone" : "Pick from my phone"}</button>
            {p.onRecord && <button type="button" className="btn btn-sm btn-ghost" onClick={p.onRecord}><Iconify icon="solar:videocamera-record-linear" className="h-4 w-4" />Record now</button>}
          </div>
        </div>
      )}

      <div className="composer-bar">
        <Menu label={<Iconify icon="solar:add-circle-linear" className="h-5 w-5" />} title="Add footage">
          {(close) => (<>
            <button type="button" className="c-item" onClick={() => { close(); pick.current?.click(); }}><Iconify icon="solar:cloud-upload-linear" className="c-ic" /><span>Upload {many ? "clips" : "a video"}<small className="block text-xs text-muted">{many ? "2–12 clips: product shots, b-roll, phone videos" : tpl.input === "long" ? "A podcast, webinar or talk, up to 2 GB" : "Phone, Zoom or camera recording"}</small></span></button>
            {p.onRecord && <button type="button" className="c-item" onClick={() => { close(); p.onRecord?.(); }}><Iconify icon="solar:videocamera-record-linear" className="c-ic" /><span>Record with teleprompter<small className="block text-xs text-muted">Your camera, your script scrolling near the lens</small></span></button>}
            {speech && <button type="button" className="c-item" onClick={() => { close(); pickRef.current?.click(); }}><Iconify icon="solar:copy-linear" className="c-ic" /><span>Add a reference reel<small className="block text-xs text-muted">Pip copies its pace, colour and caption style</small></span></button>}
          </>)}
        </Menu>
        <input ref={pick} type="file" accept="video/*" multiple={many} hidden onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
        <input ref={pickRef} type="file" accept="video/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) { p.setReference(f); if (!tpl.reference) p.onPick(TEMPLATES.find((t) => t.reference) ?? null); } e.target.value = ""; }} />

        <Menu icon={tpl.icon} label={p.auto ? `Auto · ${tpl.name}` : tpl.name} title="Edit template" wide>
          {(close) => (<>
            <Item on={p.auto} icon="solar:magic-stick-3-linear" onClick={() => { p.onPick(null); close(); }}>Auto<small className="block text-xs text-muted">Pip picks the edit from what you write</small></Item>
            {GROUPS.map((g) => (
              <div key={g}>
                <p className="c-menu-label">{g}</p>
                <div className="grid sm:grid-cols-2">
                  {TEMPLATES.filter((t) => t.group === g).map((t) => (
                    <Item key={t.id} on={!p.auto && t.id === tpl.id} icon={t.icon} onClick={() => { p.onPick(t); close(); }}>{t.name}<small className="block text-xs text-muted">{t.tagline}</small></Item>
                  ))}
                </div>
              </div>
            ))}
          </>)}
        </Menu>

        <Menu icon="solar:crop-minimalistic-linear" label={fmtLabel} set={p.formats.length > 0} title="Formats">
          {() => FORMATS.map(([a, l]) => {
            const on = p.formats.includes(a);
            return <Item key={a} on={on} onClick={() => p.setFormats((on ? p.formats.filter((x) => x !== a) : [...p.formats, a]).sort((x, y) => FORMATS.findIndex((q) => q[0] === x) - FORMATS.findIndex((q) => q[0] === y)))}><span className="font-mono">{a}</span> <span className="text-muted">{l}</span></Item>;
          })}
        </Menu>

        {speech && (
          <Menu icon="solar:clock-circle-linear" label={len} set={!!plan.targetSeconds} title="Length">
            {(close) => LENGTHS.map(([s, l]) => <Item key={l} on={plan.targetSeconds === s} onClick={() => { p.setPlan({ targetSeconds: s }); close(); }}>{l}{!s && <small className="block text-xs text-muted">Keep the whole take, tightened</small>}</Item>)}
          </Menu>
        )}
        {speech && (
          <Menu icon="solar:subtitles-linear" label={STYLE_LABEL[plan.captionStyle].replace(" captions", "")} title="Captions">
            {(close) => (Object.keys(STYLE_LABEL) as VideoPlan["captionStyle"][]).map((k) => <Item key={k} on={plan.captionStyle === k} onClick={() => { p.setPlan({ captionStyle: k }); close(); }}>{STYLE_LABEL[k]}</Item>)}
          </Menu>
        )}
        <Menu icon="solar:music-note-2-linear" label={MUSIC_LABEL[plan.music].replace(" music", "")} set={plan.music !== "none"} title="Music">
          {(close) => (Object.keys(MUSIC_LABEL) as VideoPlan["music"][]).map((k) => <Item key={k} on={plan.music === k} onClick={() => { p.setPlan({ music: k }); close(); }}>{MUSIC_LABEL[k]}</Item>)}
        </Menu>
        {!speech && (
          <Menu icon="solar:transfer-horizontal-linear" label={plan.transition && plan.transition !== "auto" ? TRANSITION_LABEL[plan.transition].replace(" transitions", "") : "Transitions"} set={!!plan.transition && plan.transition !== "auto"} title="Between shots" right>
            {(close) => TRANSITIONS.map((k) => <Item key={k} on={(plan.transition ?? "auto") === k} onClick={() => { p.setPlan({ transition: k }); close(); }}>{TRANSITION_LABEL[k]}{k === "auto" && <small className="block text-xs text-muted">Dissolves for travel, clean cuts elsewhere</small>}</Item>)}
          </Menu>
        )}
        {speech && (
          <Menu icon="solar:pallete-2-linear" label={LOOK_LABEL[plan.look].replace(" look", "")} set={plan.look !== "none"} title="Colour look" right>
            {(close) => (Object.keys(LOOK_LABEL) as VideoPlan["look"][]).map((k) => <Item key={k} on={plan.look === k} onClick={() => { p.setPlan({ look: k }); close(); }}>{LOOK_LABEL[k]}</Item>)}
          </Menu>
        )}

        <div className="ml-auto flex items-center gap-2.5">
          {(p.status || p.hint) && <span className="hidden max-w-[16rem] text-right text-xs leading-snug text-muted sm:block" role="status">{p.status || p.hint}</span>}
          {p.onRecord && (
            <button type="button" className="c-icon c-rec" onClick={p.onRecord} disabled={busy} title="Record with your camera" aria-label="Record with your camera">
              <Iconify icon="solar:videocamera-record-linear" className="h-5 w-5" />
            </button>
          )}
          <button type="button" className={`c-go ${p.ready ? "" : "is-soft"}`} disabled={busy} onClick={p.onSend} aria-label="Edit video">
            {p.thinking && !busy ? <span className="flex gap-1"><i className="pip-dot !bg-[var(--on-accent)]" /><i className="pip-dot !bg-[var(--on-accent)]" /><i className="pip-dot !bg-[var(--on-accent)]" /></span> : <Iconify icon="solar:arrow-up-linear" className="h-[1.1rem] w-[1.1rem]" />}
            Edit
          </button>
        </div>
      </div>
      {(p.status || p.hint) && <p className="px-1 pt-2 text-xs text-muted sm:hidden" role="status">{p.status || p.hint}</p>}
      {busy && <div className="c-progress" aria-hidden><i style={{ transform: `scaleX(${p.progress})` }} /></div>}
    </div>
  );
}
