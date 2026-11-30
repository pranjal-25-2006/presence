"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/client";
import { Icon } from "./ui";
import { PipAvatar } from "./pip/AskPip";
import { describePlan, MUSIC_LABEL, parseBrief, type VideoPlan } from "@/lib/videoPlan";
import { DETAIL_LABEL, detailsFromBrief, TEMPLATES, templateById, templateFor, type EditTemplate } from "@/lib/editTemplates";
import EditComposer from "./EditComposer";
import { CHUNK, Uploader } from "@/lib/upload";
import { Icon as Iconify } from "@iconify/react";

const TOGGLES = [["zoom", "Punch-in zooms"], ["studioSound", "Studio sound"], ["emojis", "Emojis"], ["pictures", "Picture cards"], ["sfx", "Sound effects"], ["broll", "Number cards"], ["removeFillers", "Cut ums & retakes"], ["lowerThird", "Name + title"], ["intro", "Intro card"], ["outro", "End card"], ["progress", "Progress bar"]] as const;

const GROUPS = ["All", "Talking", "Clips", "Marketing", "Story"] as const;
const INPUT_LABEL = { record: "Record or upload", one: "Upload one video", long: "Upload a long video", many: "Upload several clips" } as const;

/** What Pip will do, live, plus the details the edit needs and fine controls. */
function PlanStrip({ plan, setPlan, tpl, details, setDetails, fromBrief, by, speech }: {
  plan: VideoPlan; setPlan: (x: Partial<VideoPlan>) => void; tpl: EditTemplate; details: Record<string, string>; setDetails: (d: Record<string, string>) => void;
  fromBrief: Record<string, string | undefined>; by: string; speech: boolean;
}) {
  const [open, setOpen] = useState(false);
  const lines = speech ? describePlan(plan) : [`${tpl.name}: best shots picked and cut to the beat`, MUSIC_LABEL[plan.music], "Your details on screen", "Brand colours and fonts"];
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-start gap-3">
        <PipAvatar mood="happy" size={34} />
        <div className="min-w-0 flex-1">
          <p className="mb-2 text-xs text-muted">Pip&apos;s plan{by === "ai" ? " · refined by AI" : ""}. Change anything by writing it in the box or with the buttons.</p>
          <ul className="c-plan" aria-live="polite">{lines.map((l) => <li key={l}>{l}</li>)}</ul>
          {speech && <button type="button" className="mt-2.5 text-xs text-muted underline-offset-4 hover:text-text hover:underline" onClick={() => setOpen((o) => !o)} aria-expanded={open}>{open ? "Hide fine controls" : "Fine controls"}</button>}
          {open && speech && (
            <div className="mt-3 grid gap-3 sm:grid-cols-3">
              <label className="lab">Pace
                <select className="field" value={plan.pace} onChange={(e) => setPlan({ pace: e.target.value as VideoPlan["pace"] })}>
                  <option value="tight">Tight</option><option value="normal">Normal</option><option value="relaxed">Relaxed</option>
                </select>
              </label>
              <label className="lab sm:col-span-2">Hook title (empty = from your first line)
                <input className="field" value={plan.hook ?? ""} maxLength={60} onChange={(e) => setPlan({ hook: e.target.value || undefined })} />
              </label>
              <fieldset className="flex flex-wrap gap-x-4 gap-y-2 sm:col-span-3">
                {TOGGLES.map(([k, l]) => (
                  <label key={k} className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={plan[k]} onChange={(e) => setPlan({ [k]: e.target.checked })} />{l}</label>
                ))}
              </fieldset>
            </div>
          )}
        </div>
      </div>
      {(tpl.details?.length ?? 0) > 0 && (
        <div className="card grid gap-3 p-4 sm:grid-cols-2">
          <p className="text-sm sm:col-span-2"><span className="font-semibold">{tpl.name} needs a few details.</span> <span className="text-muted">Type them in the box (“product: Loopwork, cta: Try it free”) or here.</span></p>
          {tpl.details!.map((f) => {
            const req = f === "name" || f === "cta";
            const v = details[f] ?? fromBrief[f] ?? "";
            return (
              <label key={f} className={`c-slot ${f === "points" ? "sm:col-span-2" : ""} ${req && !v.trim() ? "is-missing" : ""}`}>{DETAIL_LABEL[f].label}{req && " *"}
                {f === "points"
                  ? <textarea rows={3} placeholder={DETAIL_LABEL[f].placeholder} value={v} onChange={(e) => setDetails({ ...details, [f]: e.target.value })} />
                  : <input placeholder={DETAIL_LABEL[f].placeholder} value={v} onChange={(e) => setDetails({ ...details, [f]: e.target.value })} />}
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function Studio({ draft, startUpload, base, plan, initialBrief, initialTemplate, ai }: {
  draft: { id: string; title: string; body: string } | null; startUpload: boolean; base: VideoPlan; plan: string; initialBrief: string;
  initialTemplate: string; ai: boolean;
}) {
  const router = useRouter();
  const given = templateById(initialTemplate);
  const [tpl, setTpl] = useState<EditTemplate>(() => given ?? (initialBrief ? templateFor(initialBrief) : TEMPLATES[0]));
  const [auto, setAuto] = useState(!given);
  const [group, setGroup] = useState<(typeof GROUPS)[number]>("All");
  const [recording, setRecording] = useState(!!draft && !startUpload);
  const [script, setScript] = useState(draft?.body ?? "");
  const [formats, setFormats] = useState<string[]>(tpl.formats);
  const [details, setDetails] = useState<Record<string, string>>({});
  const [files, setFiles] = useState<File[]>([]);
  const [reference, setReference] = useState<File | null>(null);
  const [err, setErr] = useState("");
  const [brief, setBrief] = useState(initialBrief);
  const [over, setOver] = useState<Partial<VideoPlan>>({});
  const [aiPlan, setAiPlan] = useState<{ plan: VideoPlan; for: string } | null>(null);
  const [thinking, setThinking] = useState(false);
  const [pct, setPct] = useState<number | null>(null);
  const [status, setStatus] = useState("");
  const recorderRef = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const tplBase = (t: EditTemplate) => ({ ...base, ...t.plan, grade: { ...base.grade } });

  useEffect(() => {
    const h = (e: Event) => setBrief((e as CustomEvent<string>).detail);
    window.addEventListener("pip:brief", h);
    return () => window.removeEventListener("pip:brief", h);
  }, []);

  function choose(t: EditTemplate) {
    setTpl(t);
    setFormats(t.formats);
    if (t.input !== "many") setFiles((f) => f.slice(0, 1));
  }
  // Auto: the template follows what you write
  useEffect(() => {
    if (!auto || brief.trim().length < 4) return;
    const t = templateFor(brief);
    if (t.id !== tpl.id && t.match.test(brief.toLowerCase())) choose(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [brief, auto]);
  // AI refines the plan a moment after you stop typing (when connected)
  useEffect(() => {
    clearTimeout(timer.current);
    if (!ai || brief.trim().length < 4) return;
    timer.current = setTimeout(async () => {
      setThinking(true);
      try { const r = await api<{ plan: VideoPlan; by: string }>("/api/video-plan", { body: { brief } }); if (r.by === "ai") setAiPlan({ plan: r.plan, for: brief }); } catch { /* the instant plan stands */ }
      setThinking(false);
    }, 900);
  }, [brief, ai]);

  const parsed = parseBrief(brief, tplBase(tpl)).plan;
  const editPlan: VideoPlan = { ...(aiPlan && aiPlan.for === brief ? { ...parsed, ...aiPlan.plan, grade: { ...parsed.grade, ...aiPlan.plan.grade } } : parsed), ...over };
  const fromBrief = detailsFromBrief(brief);
  const allDetails: Record<string, string> = {};
  for (const [k, v] of Object.entries(fromBrief)) if (v) allDetails[k] = v;
  for (const [k, v] of Object.entries(details)) if (v.trim()) allDetails[k] = v;
  const speech = tpl.kind === "talking_pro" || tpl.kind === "clips" || tpl.kind === "ugc";
  const missing = (tpl.details ?? []).filter((f) => (f === "name" || f === "cta") && !allDetails[f]?.trim());
  const needFiles = tpl.input === "many" ? 2 : 1;
  const canRecord = tpl.input === "record";

  async function newProject() {
    // "Loopwork · Product Promo", else the draft's title, else the first few words of the prompt
    const words = brief.replace(/\b\w+\s*:\s*/g, "").split(/[.,;\n]/)[0].trim().split(/\s+/).filter(Boolean);
    const said = words.length >= 2 ? words.slice(0, 7).join(" ") : "";
    const name = (allDetails.name || allDetails.title ? `${allDetails.name || allDetails.title} · ${tpl.name}`
      : draft?.title || (said ? said[0].toUpperCase() + said.slice(1) : `${tpl.name} · ${new Date().toLocaleDateString("en-GB")}`)).slice(0, 60);
    const { id } = await api<{ id: string }>("/api/projects", { body: { name, formats, template: tpl.id, details: allDetails, brief, plan: editPlan, draftId: draft?.id } });
    if (reference) {
      setStatus("Uploading the reference…");
      const up = new Uploader(id, reference.name, () => {}, "&kind=reference");
      for (let o = 0; o < reference.size; o += CHUNK) up.push(reference.slice(o, o + CHUNK));
      await up.done();
    }
    return id;
  }
  async function start(id: string) {
    await api(`/api/projects/${id}/start`, { method: "POST" });
    router.push(`/videos/${id}`);
  }
  async function upload() {
    setErr("");
    try {
      setPct(0); setStatus("Starting…");
      const id = await newProject();
      setStatus("Uploading 0%");
      const total = files.reduce((n, f) => n + f.size, 0);
      let done = 0;
      for (const [k, file] of files.entries()) {
        const up = new Uploader(id, file.name, (sent, _p, failing) => { const v = (done + sent) / total; setPct(v); setStatus(failing ? "Connection dropped, retrying… nothing is lost" : `Uploading ${Math.round(v * 100)}%`); }, `&index=${k}`);
        for (let o = 0; o < file.size; o += CHUNK) up.push(file.slice(o, o + CHUNK));
        await up.done();
        done += file.size;
      }
      setStatus("Pip is starting the edit…");
      await start(id);
    } catch (e) { setErr((e as Error).message); setPct(null); setStatus(""); }
  }
  function openRecorder() {
    setRecording(true);
    setTimeout(() => recorderRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  }

  const hint = formats.length === 0 ? "Pick at least one format."
    : tpl.reference && !reference ? "Add the reel to copy with +."
    : missing.length ? `Add the ${missing.map((m) => DETAIL_LABEL[m].label.toLowerCase()).join(" and ")}.`
    : files.length < needFiles ? (canRecord ? "Drop a video in the box, or record one." : tpl.input === "many" ? (files.length ? "Add at least one more clip." : "Drop 2–12 clips in the box.") : "Drop your video in the box.")
    : "";
  const blocked = formats.length === 0 || missing.length > 0 || (!!tpl.reference && !reference);
  const go = files.length >= needFiles
    ? { label: "Edit video", icon: "solar:magic-stick-3-bold", disabled: blocked, onClick: () => void upload() }
    : canRecord
      ? { label: "Record", icon: "solar:videocamera-record-bold", disabled: blocked, onClick: openRecorder }
      : { label: "Edit video", icon: "solar:magic-stick-3-bold", disabled: true, onClick: () => {} };
  const shown = TEMPLATES.filter((t) => group === "All" || t.group === group);
  const setPlan = (x: Partial<VideoPlan>) => setOver((o) => ({ ...o, ...x }));

  return (
    <div className="grid gap-6">
      <EditComposer tpl={tpl} auto={auto} onPick={(t) => { if (!t) { setAuto(true); choose(templateFor(brief)); } else { setAuto(false); choose(t); } }}
        brief={brief} setBrief={setBrief} plan={editPlan} setPlan={setPlan}
        formats={formats} setFormats={setFormats} files={files} setFiles={setFiles} reference={reference} setReference={setReference}
        go={go} hint={hint} onRecord={canRecord ? openRecorder : null} progress={pct} status={status} thinking={thinking} />
      {err && <p className="note warn" role="alert">{err}</p>}
      {plan === "free" && <p className="-mt-3 text-xs text-muted">Free plan: 1 video a month, with a small watermark.</p>}

      <PlanStrip plan={editPlan} setPlan={setPlan} tpl={tpl} details={details} setDetails={setDetails} fromBrief={fromBrief} by={aiPlan?.for === brief ? "ai" : ""} speech={speech} />

      {recording && canRecord && (
        <section ref={recorderRef} aria-label="Record" className="scroll-mt-6">
          <div className="mb-3 flex items-center justify-between"><p className="tag">Record with teleprompter</p><button className="text-xs text-muted hover:text-text" onClick={() => setRecording(false)}>Close</button></div>
          {blocked ? <p className="note">{hint}</p> : <Recorder script={script} setScript={setScript} newProject={newProject} start={start} setErr={setErr} />}
        </section>
      )}

      <section aria-label="Edits" data-pip="templates">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="tag">Or start from an edit</p>
          <div className="flex flex-wrap gap-1.5">{GROUPS.map((g) => <button key={g} className={`chip ${group === g ? "chip-on" : "hover:text-text"}`} onClick={() => setGroup(g)}>{g}</button>)}</div>
        </div>
        <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 xl:grid-cols-5">
          {shown.map((t) => (
            <button key={t.id} onClick={() => { setAuto(false); choose(t); if (!brief.trim()) setBrief(t.example); window.scrollTo({ top: 0, behavior: "smooth" }); }} aria-pressed={!auto && tpl.id === t.id}
              className={`tpl-card text-left ${tpl.id === t.id ? "is-on" : ""}`}>
              <Iconify icon={t.icon} className="mb-3 h-6 w-6" />
              <span className="block text-sm font-semibold leading-tight">{t.name}</span>
              <span className="mt-1 block text-xs leading-snug text-muted">{t.tagline}</span>
              <span className="mt-3 block text-[.68rem] uppercase tracking-wider text-muted">{INPUT_LABEL[t.input]}{t.reference ? " + reference" : ""}</span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

function Recorder({ script, setScript, newProject, start, setErr }: {
  script: string; setScript: (s: string) => void; newProject: () => Promise<string>; start: (id: string) => Promise<void>; setErr: (s: string) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const prompter = useRef<HTMLDivElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const up = useRef<Uploader | null>(null);
  const project = useRef<string | null>(null);
  const raf = useRef(0);
  const [state, setState] = useState<"idle" | "ready" | "countdown" | "recording" | "stopped" | "finishing">("idle");
  const [count, setCount] = useState(3);
  const [speed, setSpeed] = useState(40);
  const [size, setSize] = useState(34);
  const [mirror, setMirror] = useState(true);
  const [level, setLevel] = useState(0);
  const [secs, setSecs] = useState(0);
  const [upl, setUpl] = useState({ sent: 0, pending: 0, failing: false });
  const [editing, setEditing] = useState(!script);

  useEffect(() => () => { stream.current?.getTracks().forEach((t) => t.stop()); cancelAnimationFrame(raf.current); }, []);

  async function camera() {
    setErr("");
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1920 }, height: { ideal: 1080 }, facingMode: "user" }, audio: { echoCancellation: true, noiseSuppression: true } });
      stream.current = s;
      if (video.current) { video.current.srcObject = s; await video.current.play().catch(() => {}); }
      // audio level meter
      const ctx = new AudioContext();
      const an = ctx.createAnalyser();
      an.fftSize = 512;
      ctx.createMediaStreamSource(s).connect(an);
      const buf = new Uint8Array(an.fftSize);
      const tick = () => {
        an.getByteTimeDomainData(buf);
        let peak = 0;
        for (const v of buf) peak = Math.max(peak, Math.abs(v - 128));
        setLevel(peak / 128);
        raf.current = requestAnimationFrame(tick);
      };
      tick();
      setState("ready");
    } catch {
      setErr("Camera or microphone blocked. Allow access in the browser's address bar, or upload a recording instead.");
    }
  }

  async function record() {
    if (!stream.current) return;
    setErr("");
    try {
      if (!project.current) project.current = await newProject();
    } catch (e) { setErr((e as Error).message); return; }
    setState("countdown");
    for (let i = 3; i > 0; i--) { setCount(i); await new Promise((r) => setTimeout(r, 1000)); }
    const mime = ["video/mp4;codecs=avc1,mp4a", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm"].find((m) => MediaRecorder.isTypeSupported(m)) ?? "";
    const ext = mime.startsWith("video/mp4") ? "take.mp4" : "take.webm";
    up.current = new Uploader(project.current, ext, (sent, pending, failing) => setUpl({ sent, pending, failing }));
    const r = new MediaRecorder(stream.current, mime ? { mimeType: mime, videoBitsPerSecond: 6_000_000 } : undefined);
    r.ondataavailable = (e) => { if (e.data.size) up.current?.push(e.data); };
    r.start(1000); // a chunk every second goes up while you talk
    rec.current = r;
    setSecs(0);
    setState("recording");
    if (prompter.current) prompter.current.scrollTop = 0;
  }

  // scroll the prompter and count seconds while recording
  useEffect(() => {
    if (state !== "recording") return;
    let last = performance.now();
    let acc = 0;
    let id = 0;
    const step = (t: number) => {
      const dt = (t - last) / 1000;
      last = t;
      acc += dt;
      if (prompter.current) prompter.current.scrollTop += speed * dt;
      setSecs(Math.floor(acc));
      id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [state, speed]);

  function stop() {
    rec.current?.stop();
    setState("stopped");
  }

  function retake() {
    rec.current?.stop();
    if (up.current) up.current.stopped = true;
    up.current = null;
    setUpl({ sent: 0, pending: 0, failing: false });
    setState("ready"); // next take restarts the upload at byte 0, replacing this one
  }

  async function finish() {
    if (!project.current || !up.current) return;
    setState("finishing");
    await new Promise((r) => setTimeout(r, 400)); // let the last chunk arrive
    await up.current.done();
    try { await start(project.current); } catch (e) { setErr((e as Error).message); setState("stopped"); }
  }

  const mb = (n: number) => (n / 1048576).toFixed(1);
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
      <div className="relative overflow-hidden rounded-2xl border border-line bg-black" style={{ aspectRatio: "16 / 10" }}>
        <video ref={video} muted playsInline className="h-full w-full object-cover" style={{ transform: mirror ? "scaleX(-1)" : undefined }} aria-label="Camera preview" />
        {state === "idle" && (
          <div className="absolute inset-0 grid place-items-center">
            <button className="btn btn-accent" onClick={camera}><Icon name="studio" />Turn on camera</button>
          </div>
        )}
        {/* teleprompter near the lens: top of the frame */}
        {state !== "idle" && script && (
          <div ref={prompter} className="prompter no-scrollbar absolute inset-x-0 top-0 h-[46%] overflow-y-auto bg-black/55 px-6 pt-16 text-center font-semibold leading-snug" style={{ fontSize: size }} aria-live="off">
            <p className="whitespace-pre-wrap pb-[60%]">{script}</p>
          </div>
        )}
        {state === "countdown" && <div className="absolute inset-0 grid place-items-center bg-black/40"><span className="display text-[10rem] text-accent" aria-live="assertive">{count}</span></div>}
        {state === "recording" && (
          <div className="absolute left-4 top-4 flex items-center gap-2 rounded-full bg-black/70 px-3 py-1.5 text-sm"><span className="rec" />REC {Math.floor(secs / 60)}:{String(secs % 60).padStart(2, "0")}</div>
        )}
        {state !== "idle" && (
          <div className="absolute bottom-4 left-4 right-4 flex items-center gap-3">
            <Icon name="mic" className="h-4 w-4 flex-none" />
            <div className="h-1.5 flex-1 overflow-hidden rounded bg-white/20" role="meter" aria-label="Microphone level" aria-valuenow={Math.round(level * 100)} aria-valuemin={0} aria-valuemax={100}>
              <div className="h-full rounded" style={{ width: `${Math.min(100, level * 160)}%`, background: level > 0.85 ? "var(--danger)" : "var(--accent)" }} />
            </div>
          </div>
        )}
      </div>

      <div className="grid content-start gap-3">
        <div className="card grid gap-3 p-4">
          {state === "ready" && <button className="btn btn-accent" onClick={record}><span className="rec" />Record (3-second countdown)</button>}
          {state === "recording" && <button className="btn" onClick={stop}>Stop</button>}
          {(state === "recording" || state === "stopped") && <button className="btn btn-ghost" onClick={retake}>Retake</button>}
          {state === "stopped" && <button className="btn btn-accent" onClick={finish}>Use this take</button>}
          {state === "finishing" && <p className="text-sm" role="status">Finishing upload… {upl.pending ? `${mb(upl.pending)} MB left` : ""}</p>}
          {(state === "recording" || state === "stopped" || state === "finishing") && (
            <p className="text-xs text-muted" role="status">{upl.failing ? "Connection dropped. Recording continues; chunks will retry." : `Uploaded ${mb(upl.sent)} MB while you talk.`}</p>
          )}
          <label className="lab">Scroll speed<input type="range" min={10} max={120} value={speed} onChange={(e) => setSpeed(+e.target.value)} className="accent-[var(--accent)]" /></label>
          <label className="lab">Text size<input type="range" min={22} max={60} value={size} onChange={(e) => setSize(+e.target.value)} className="accent-[var(--accent)]" /></label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-[var(--accent)]" checked={mirror} onChange={(e) => setMirror(e.target.checked)} />Mirror preview</label>
        </div>
        <div className="card grid gap-2 p-4">
          <div className="flex items-center justify-between"><span className="tag">Script</span>
            <button className="text-xs text-muted hover:text-text" onClick={() => setEditing((x) => !x)}>{editing ? "Done" : "Edit"}</button></div>
          {editing ? <textarea className="field min-h-48" value={script} onChange={(e) => setScript(e.target.value)} placeholder="Paste or write what you'll say. Or just talk without a script." />
            : <p className="line-clamp-6 whitespace-pre-wrap text-sm text-muted">{script || "No script. You can talk freely."}</p>}
          <p className="text-xs text-muted">About {Math.round(script.split(/\s+/).filter(Boolean).length / 2.5)}s at a normal pace. Don&apos;t worry about mistakes: say the line again and we cut the bad take.</p>
        </div>
      </div>
    </div>
  );
}
