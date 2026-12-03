// Turns a plain-words video brief ("energetic, karaoke captions, under 40 seconds, no music") into concrete
// engine settings, and describes them back to the user before anything renders. Pure: runs in the browser
// (live preview as you type) and on the server. With AI connected, lib/ai.ts refines free-form briefs.

export type CaptionStyle = "karaoke" | "bold_pop" | "hormozi" | "boxed" | "minimal";
export type Music = "chill" | "upbeat" | "cinematic" | "hype" | "none";
export type Look = "none" | "clean" | "warm" | "film" | "moody" | "punchy" | "mono";
export type Transition = "auto" | "cut" | "dissolve" | "fade" | "flash" | "wipe" | "slide" | "zoom";
export const TRANSITIONS: Transition[] = ["auto", "cut", "dissolve", "fade", "flash", "wipe", "slide", "zoom"];
export const TRANSITION_LABEL: Record<Transition, string> = { auto: "Transitions picked for the video", cut: "Straight cuts", dissolve: "Dissolve transitions", fade: "Fade-through-black transitions", flash: "White flash transitions", wipe: "Wipe transitions", slide: "Slide transitions", zoom: "Zoom transitions" };
export const LOOK_LABEL: Record<Look, string> = { none: "Original colour", clean: "Clean look", warm: "Warm look", film: "Film look", moody: "Moody look", punchy: "Punchy colour", mono: "Black and white" };

export type VideoPlan = {
  captionStyle: CaptionStyle;
  music: Music;
  pace: "tight" | "normal" | "relaxed";
  targetSeconds?: number;
  hook?: string;           // custom hook title; "" = no hook
  captionScale?: number;
  emojis: boolean;
  pictures: boolean;
  sfx: boolean;
  broll: boolean;
  progress: boolean;
  removeFillers: boolean;
  grade: { warmth?: number; brightness?: number; saturation?: number };
  look: Look;
  zoom: boolean;           // punch-in zooms on key lines
  studioSound: boolean;    // noise removal + voice clean-up
  lowerThird: boolean;
  intro: boolean;
  outro: boolean;
  clips?: number;          // long video -> clips
  transition?: Transition; // between shots, on footage edits (promo, montage, travel)
};

export const STYLE_LABEL: Record<CaptionStyle, string> = { karaoke: "Karaoke captions", bold_pop: "Bold pop captions", hormozi: "Punchy big-word captions", boxed: "Boxed captions", minimal: "Minimal captions" };
export const MUSIC_LABEL: Record<Music, string> = { chill: "Chill music", upbeat: "Upbeat music", cinematic: "Cinematic music", hype: "Hype music", none: "No music" };
const PACE_GAP = { tight: 0.22, normal: 0.45, relaxed: 0.75 };

export function defaultPlan(d: Partial<VideoPlan> = {}): VideoPlan {
  return {
    captionStyle: "karaoke", music: "chill", pace: "normal", emojis: true, pictures: true, sfx: true, broll: true,
    progress: true, removeFillers: true, grade: {}, look: "clean", zoom: true, studioSound: true, lowerThird: true, intro: false, outro: true, ...d,
  };
}

const has = (t: string, re: RegExp) => re.test(t);
const neg = (t: string, word: string) => new RegExp(`\\b(no|without|remove|hide|skip|don'?t (add|use|want))\\b[^.,;]{0,20}\\b${word}`).test(t);

/** Rule-based reading of a brief. Anything it doesn't understand is left to AI (when connected) or ignored. */
export function parseBrief(brief: string, base: VideoPlan): { plan: VideoPlan; understood: string[]; leftover: string } {
  const t = ` ${brief.toLowerCase()} `;
  const p: VideoPlan = { ...base, grade: { ...base.grade } };
  const understood: string[] = [];
  const hit = (s: string) => understood.push(s);

  // vibe words set several things at once
  if (has(t, /\b(energetic|high energy|hype|punchy|fast|viral|tiktok)\b/)) { p.pace = "tight"; p.captionStyle = "hormozi"; p.music = "hype"; hit("energetic"); }
  if (has(t, /\b(calm|chill|relaxed|soft|gentle)\b/)) { p.pace = "relaxed"; p.music = "chill"; p.captionStyle = "minimal"; hit("calm"); }
  if (has(t, /\b(professional|corporate|clean|linkedin|polished|premium)\b/)) { p.captionStyle = "boxed"; p.emojis = false; p.sfx = false; p.music = p.music === "hype" ? "cinematic" : p.music; hit("professional"); }
  if (has(t, /\b(cinematic|moody|dramatic|story)\b/)) { p.music = "cinematic"; p.captionStyle = "minimal"; p.grade.saturation = 1.1; hit("cinematic"); }
  if (has(t, /\b(fun|playful|casual)\b/)) { p.captionStyle = "bold_pop"; p.emojis = true; p.music = "upbeat"; hit("playful"); }

  // explicit settings win over vibes
  for (const [re, s] of [[/karaoke/, "karaoke"], [/\b(hormozi|big words?|word by word)\b/, "hormozi"], [/\bbox(ed)?\b/, "boxed"], [/\bminimal\b/, "minimal"], [/\bbold\b/, "bold_pop"]] as const) {
    if (has(t, re)) { p.captionStyle = s; hit(STYLE_LABEL[s]); break; }
  }
  if (neg(t, "music") || has(t, /\bno (bg|background) (music|song)/)) { p.music = "none"; hit("no music"); }
  else for (const m of ["chill", "upbeat", "cinematic", "hype"] as const) if (has(t, new RegExp(`\\b${m}\\b[^.,]{0,15}(music|track|song|beat)`))) { p.music = m; hit(`${m} music`); }
  if (has(t, /\b(tight|snappy|no pauses|cut (the )?pauses|faster)\b/)) { p.pace = "tight"; hit("tight cuts"); }
  if (has(t, /\b(slower|breathing room|natural pace)\b/)) { p.pace = "relaxed"; hit("relaxed pace"); }

  const under = t.match(/(?:under|max(?:imum)?|less than|within|at most|upto|up to|around|about|~)\s*(\d{1,3})\s*(?:s\b|sec|second)/);
  const exact = t.match(/\b(\d{1,3})\s*(?:s\b|sec|second)s?\b(?:\s*(?:long|video|reel|max))?/);
  const mins = t.match(/(?:under|max|about|around)?\s*(\d)\s*(?:min|minute)/);
  const secs = under ? +under[1] : mins ? +mins[1] * 60 : exact ? +exact[1] : undefined;
  if (secs && secs >= 10 && secs <= 600) { p.targetSeconds = secs; hit(`about ${secs}s`); }

  const clips = t.match(/(\d{1,2})\s*(clips|reels|shorts|videos)/);
  if (clips) { p.clips = Math.max(1, Math.min(10, +clips[1])); hit(`${p.clips} clips`); }

  // hook: quoted text as-is, otherwise up to the next comma or full stop
  const hook = brief.match(/hook\s*(?:to|:|=|should be|saying|says)\s*(?:["“']([^"”'\n]{2,60})["”']|([^,.;\n]{2,60}))/i);
  if (hook) { p.hook = (hook[1] ?? hook[2]).trim(); hit(`hook “${p.hook}”`); }
  else if (neg(t, "hook")) { p.hook = ""; hit("no hook title"); }

  if (has(t, /\b(big(ger)?|large(r)?) captions?\b/)) { p.captionScale = 1.25; hit("bigger captions"); }
  if (has(t, /\bsmall(er)? captions?\b/)) { p.captionScale = 0.85; hit("smaller captions"); }
  if (neg(t, "emoji")) { p.emojis = false; hit("no emojis"); }
  if (neg(t, "(pictures|images|photos)")) { p.pictures = false; hit("no picture cards"); }
  if (neg(t, "(sound effects|sfx|whoosh)")) { p.sfx = false; hit("no sound effects"); }
  if (neg(t, "b-?roll")) { p.broll = false; hit("no B-roll"); }
  if (neg(t, "progress")) { p.progress = false; hit("no progress bar"); }
  if (has(t, /\b(keep|leave) (the )?(ums|fillers|mistakes)\b/)) { p.removeFillers = false; hit("keep fillers"); }
  for (const [re, look] of [[/\b(black and white|b&w|monochrome|mono)\b/, "mono"], [/\bmoody\b/, "moody"], [/\b(film|filmic)\b/, "film"], [/\bpunchy colou?rs?\b|\bvibrant\b/, "punchy"], [/\bwarm look\b/, "warm"], [/\bclean look\b/, "clean"], [/\b(no (colou?r )?grade|original colou?rs?)\b/, "none"]] as const) {
    if (has(t, re)) { p.look = look; hit(LOOK_LABEL[look]); break; }
  }
  if (neg(t, "(zoom|zooms|punch.?ins?)")) { p.zoom = false; hit("no zooms"); } else if (has(t, /\b(zoom|zooms|punch.?ins?)\b/)) { p.zoom = true; hit("punch-in zooms"); }
  if (neg(t, "(studio sound|audio clean)")) { p.studioSound = false; hit("original audio"); } else if (has(t, /\b(studio sound|clean (up )?(the )?audio|remove (the )?noise|noisy)\b/)) { p.studioSound = true; hit("studio sound"); }
  if (has(t, /\bwarm(er)?\b/)) { p.grade.warmth = 0.06; hit("warmer colour"); }
  if (has(t, /\b(cool(er)?|cold)\b/)) { p.grade.warmth = -0.06; hit("cooler colour"); }
  if (has(t, /\bbright(er)?\b/)) { p.grade.brightness = 0.05; hit("brighter"); }
  if (has(t, /\b(vibrant|colorful|colourful|pop)\b/)) { p.grade.saturation = 1.15; hit("more colour"); }

  if (neg(t, "(name|lower.?third|title card)")) { p.lowerThird = false; hit("no name tag"); }
  if (neg(t, "intro")) { p.intro = false; hit("no intro"); } else if (has(t, /\b(add|with|include)\b[^.,]{0,10}\bintro\b/)) { p.intro = true; hit("intro card"); }
  if (neg(t, "(outro|end card|cta)")) { p.outro = false; hit("no end card"); }

  // transitions between shots (footage edits)
  if (has(t, /\b(no transitions?|hard cuts?|straight cuts?)\b/)) { p.transition = "cut"; hit("straight cuts"); }
  else {
    const tr = ([["dissolve", /\b(dissolves?|cross-?fades?|smooth(er)? (cuts|transitions))\b/], ["flash", /\bflash transitions?\b/], ["fade", /\bfade transitions?\b/], ["wipe", /\bwipes?\b/], ["slide", /\bslide transitions?\b/], ["zoom", /\bzoom transitions?\b/]] as const).find(([, re]) => re.test(t));
    if (tr) { p.transition = tr[0]; hit(`${tr[0]} transitions`); }
  }

  // what's left after removing understood phrases (sent to AI when connected)
  const leftover = understood.length ? "" : brief.trim();
  return { plan: p, understood, leftover };
}

/** "Here's what I'll do": one short line per setting, in plain words. */
export function describePlan(p: VideoPlan): string[] {
  const out = [STYLE_LABEL[p.captionStyle] + (p.captionScale && p.captionScale > 1 ? ", bigger" : p.captionScale && p.captionScale < 1 ? ", smaller" : "")];
  out.push(MUSIC_LABEL[p.music]);
  out.push(p.pace === "tight" ? "Tight cuts, pauses removed" : p.pace === "relaxed" ? "Relaxed pace, natural pauses" : "Pauses trimmed");
  if (p.removeFillers) out.push("Ums and retakes cut");
  if (p.zoom) out.push("Punch-in zooms on key lines");
  if (p.studioSound) out.push("Studio sound");
  if (p.look !== "none") out.push(LOOK_LABEL[p.look]);
  if (p.transition && p.transition !== "auto") out.push(TRANSITION_LABEL[p.transition]);
  if (p.targetSeconds) out.push(`Best ${p.targetSeconds}s kept`);
  if (p.clips) out.push(`${p.clips} best moments as clips`);
  if (p.hook === "") out.push("No hook title");
  else if (p.hook) out.push(`Hook: “${p.hook}”`);
  else out.push("Hook title from your first line");
  const extras = [p.emojis && "emojis", p.pictures && "picture cards", p.sfx && "sound effects", p.broll && "number cards"].filter(Boolean);
  out.push(extras.length ? `Adds ${extras.join(", ")}` : "No pop-ups");
  const brand = [p.lowerThird && "name + title", p.intro && "intro card", p.outro && "end card"].filter(Boolean);
  if (brand.length) out.push(`Your ${brand.join(", ")}`);
  const g = p.grade;
  if (g.warmth || g.brightness || (g.saturation && g.saturation !== 1)) out.push([g.warmth ? (g.warmth > 0 ? "Warmer" : "Cooler") : "", g.brightness ? "brighter" : "", g.saturation && g.saturation > 1 ? "more colour" : ""].filter(Boolean).join(", ") + " look");
  return out;
}

/** The engine's options for every clip (see engine/tweak.py and pipeline.render). */
export function engineOptions(p: VideoPlan) {
  return {
    options: {
      max_gap: PACE_GAP[p.pace], music: p.music, emojis: p.emojis, pictures: p.pictures, progress: p.progress,
      remove_fillers: p.removeFillers, remove_retakes: p.removeFillers,
      ...(p.captionScale ? { caption_scale: p.captionScale } : {}),
      zoom: p.zoom ? "punch" : "none", studio_sound: p.studioSound,
      grade: { ...p.grade, ...(p.look !== "none" ? { look: p.look } : {}) },
    },
    clip: { ...(p.hook !== undefined ? { hook: p.hook } : {}), sfx: p.sfx, ...(p.broll ? {} : { broll: false }) },
    target_seconds: p.targetSeconds ?? null,
    clip_count: p.clips ?? null,
    transition: p.transition ?? "auto",
  };
}

const STYLES = ["karaoke", "bold_pop", "hormozi", "boxed", "minimal"];
const MUSICS = ["chill", "upbeat", "cinematic", "hype", "none"];
const clampN = (v: unknown, lo: number, hi: number) => (typeof v === "number" && isFinite(v) ? Math.max(lo, Math.min(hi, v)) : undefined);

/** Accept a plan from the browser safely: unknown or invalid fields fall back to the base plan. */
export function sanitizePlan(x: unknown, base: VideoPlan): VideoPlan {
  const o = (x && typeof x === "object" ? x : {}) as Record<string, unknown>;
  const b = (k: keyof VideoPlan) => (typeof o[k] === "boolean" ? (o[k] as boolean) : (base[k] as boolean));
  const g = (o.grade && typeof o.grade === "object" ? o.grade : {}) as Record<string, unknown>;
  return {
    captionStyle: STYLES.includes(o.captionStyle as string) ? (o.captionStyle as CaptionStyle) : base.captionStyle,
    music: MUSICS.includes(o.music as string) ? (o.music as Music) : base.music,
    pace: ["tight", "normal", "relaxed"].includes(o.pace as string) ? (o.pace as VideoPlan["pace"]) : base.pace,
    targetSeconds: clampN(o.targetSeconds, 10, 600),
    hook: typeof o.hook === "string" ? o.hook.slice(0, 60) : undefined,
    captionScale: clampN(o.captionScale, 0.6, 1.6),
    emojis: b("emojis"), pictures: b("pictures"), sfx: b("sfx"), broll: b("broll"), progress: b("progress"),
    removeFillers: b("removeFillers"), lowerThird: b("lowerThird"), intro: b("intro"), outro: b("outro"),
    zoom: b("zoom"), studioSound: b("studioSound"),
    look: ["none", "clean", "warm", "film", "moody", "punchy", "mono"].includes(o.look as string) ? (o.look as Look) : base.look,
    grade: { warmth: clampN(g.warmth, -0.15, 0.15), brightness: clampN(g.brightness, -0.15, 0.15), saturation: clampN(g.saturation, 0.5, 1.5) },
    clips: clampN(o.clips, 1, 10),
    transition: TRANSITIONS.includes(o.transition as Transition) ? (o.transition as Transition) : base.transition,
  };
}
