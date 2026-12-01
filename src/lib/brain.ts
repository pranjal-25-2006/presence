// The Brand Brain: shape, defaults, local voice analysis and writing guardrails.
// Pure functions only (safe to import from client components).

export type Kit = {
  name: string;
  title: string;          // "Founder, Acme"
  handle: string;         // "@you"
  accent: string;         // hex, one accent colour
  background: string;     // hex
  font: "condensed" | "serif" | "sans";
  captionStyle: "karaoke" | "bold_pop" | "hormozi" | "boxed" | "minimal";
  cta: string;            // "Follow for more on X"
  headshot?: string;      // file name in the user's media folder
  logo?: string;
  intro: boolean;         // brand card at the start of videos
  outro: boolean;         // brand card at the end of videos
  lowerThird: boolean;    // name + title in the first seconds of videos
};

export type VoiceStats = {
  samples: number;
  words: number;
  avgSentenceWords: number;
  avgPostWords: number;
  shortLineShare: number;   // share of lines with 8 words or fewer
  questionOpeners: number;  // share of posts starting with a question
  emojiPerPost: number;
  hashtagsPerPost: number;
  bulletShare: number;      // share of posts using lists
  firstPerson: number;      // "I" per 100 words
  emDashes: number;         // per post
  topWords: string[];
};

export type Voice = {
  stats?: VoiceStats;
  summary: string[];        // plain-language lines shown to the user
  tone?: string;            // from AI
  doList?: string[];        // from AI
  dontList?: string[];      // from AI
  updatedAt?: string;
  by?: string;              // "local analysis" | model id
};

export type BrainData = {
  step: number;             // onboarding progress, 0..STEPS
  onboarded: boolean;
  role: string;
  company: string;
  audience: string;
  pillars: string[];
  opinions: string[];
  story: string;
  wins: string[];           // wins and lessons
  wordsUse: string[];
  wordsAvoid: string[];
  likedPosts: string[];     // posts by others they like
  samples: string[];        // their own past posts / transcripts
  goals: string;
  cadence: number;          // posts per week
  kit: Kit;
  voice: Voice;
  consent?: { avatar?: { at: string; text: string } };
  autopilot?: { on: boolean; lastWeek?: string; lastRun?: string; lastNote?: string }; // weekly autopilot
  reels?: { targets: string[]; remember: boolean }; // where finished reels go; remember = don't ask which socials again (approval is still asked)
};

export const DEFAULT_KIT: Kit = {
  name: "", title: "", handle: "", accent: "#E8FF59", background: "#0D0D10", font: "condensed",
  captionStyle: "karaoke", cta: "Follow for more", intro: false, outro: true, lowerThird: true,
};

export function emptyBrain(name = ""): BrainData {
  return {
    step: 0, onboarded: false, role: "", company: "", audience: "", pillars: [], opinions: [], story: "",
    wins: [], wordsUse: [], wordsAvoid: [], likedPosts: [], samples: [], goals: "", cadence: 3,
    kit: { ...DEFAULT_KIT, name }, voice: { summary: [] },
  };
}

/** Fill any missing keys (old rows, partial saves). */
export function normalizeBrain(d: Partial<BrainData> | null | undefined, name = ""): BrainData {
  const base = emptyBrain(name);
  const out = { ...base, ...(d ?? {}) } as BrainData;
  out.kit = { ...base.kit, ...(d?.kit ?? {}) };
  out.voice = { ...base.voice, ...(d?.voice ?? {}) };
  for (const k of ["pillars", "opinions", "wins", "wordsUse", "wordsAvoid", "likedPosts", "samples"] as const) {
    if (!Array.isArray(out[k])) out[k] = [];
  }
  return out;
}

export const IDEA_TYPES: Record<string, string> = {
  lesson: "Lesson learned", contrarian: "Contrarian take", howto: "How-to", story: "Story", bts: "Behind the scenes",
  myth: "Myth vs fact", mistake: "Mistake I made", list: "List", prediction: "Prediction", case: "Case study",
};

export const FORMATS: Record<string, string> = {
  linkedin: "LinkedIn post", x: "X post", thread: "X thread", instagram: "Instagram caption",
  carousel: "Carousel", video: "Talking-head video", quote: "Quote card",
};

/** How complete the Brain is, 0..100, and what is missing. */
export function brainScore(b: BrainData) {
  const parts: [boolean, string][] = [
    [!!b.role, "your role"], [!!b.audience, "who you talk to"], [b.pillars.length >= 3, "3 topics"],
    [b.opinions.length >= 1, "an opinion"], [!!b.story, "your story"], [b.wins.length >= 1, "a win or lesson"],
    [b.samples.length >= 3, "3 past posts"], [!!b.kit.name && !!b.kit.title, "name and title"],
    [!!b.kit.headshot, "a headshot"],
  ];
  const done = parts.filter((p) => p[0]).length;
  return { score: Math.round((done / parts.length) * 100), missing: parts.filter((p) => !p[0]).map((p) => p[1]) };
}

// ------------------------------------------------------------- local voice analysis (no AI)
const STOP = new Set(("the a an and or but if then so to of in on at for with from by as is are was were be been it its this that " +
  "these those i you we they he she my your our their me us them not no do does did have has had will would can could should " +
  "just about into out up what when how why who which there here more most very really than also all any some one get got " +
  "make made like don't it's i'm you're").split(" "));
const EMOJI = /\p{Extended_Pictographic}/gu;

export function analyzeVoice(samples: string[]): Voice {
  const posts = samples.map((s) => s.trim()).filter((s) => s.length > 20);
  if (!posts.length) return { summary: [] };
  let words = 0, sentences = 0, lines = 0, shortLines = 0, qOpen = 0, emoji = 0, tags = 0, bullets = 0, iCount = 0, dashes = 0;
  const freq = new Map<string, number>();
  for (const p of posts) {
    const ws = p.match(/[\p{L}'’]+/gu) ?? [];
    words += ws.length;
    sentences += Math.max(1, (p.match(/[.!?]+(\s|$)/g) ?? []).length);
    const ls = p.split(/\n+/).map((l) => l.trim()).filter(Boolean);
    lines += ls.length;
    shortLines += ls.filter((l) => l.split(/\s+/).length <= 8).length;
    if (/\?/.test(ls[0] ?? "")) qOpen++;
    emoji += (p.match(EMOJI) ?? []).length;
    tags += (p.match(/(^|\s)#\w+/g) ?? []).length;
    if (/^\s*([-•*→✅]|\d+[.)])\s/m.test(p)) bullets++;
    dashes += (p.match(/—/g) ?? []).length;
    for (const w of ws) {
      const lw = w.toLowerCase().replace(/’/g, "'");
      if (lw === "i") iCount++;
      if (lw.length > 3 && !STOP.has(lw)) freq.set(lw, (freq.get(lw) ?? 0) + 1);
    }
  }
  const n = posts.length;
  const stats: VoiceStats = {
    samples: n, words, avgSentenceWords: +(words / sentences).toFixed(1), avgPostWords: Math.round(words / n),
    shortLineShare: +(shortLines / Math.max(1, lines)).toFixed(2), questionOpeners: +(qOpen / n).toFixed(2),
    emojiPerPost: +(emoji / n).toFixed(1), hashtagsPerPost: +(tags / n).toFixed(1), bulletShare: +(bullets / n).toFixed(2),
    firstPerson: +((iCount / Math.max(1, words)) * 100).toFixed(1), emDashes: +(dashes / n).toFixed(1),
    topWords: [...freq.entries()].filter(([, c]) => c >= 2).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([w]) => w),
  };
  return { stats, summary: describeVoice(stats), by: "local analysis", updatedAt: new Date().toISOString() };
}

export function describeVoice(s: VoiceStats): string[] {
  const out: string[] = [];
  out.push(s.avgSentenceWords <= 11 ? `You write short, punchy sentences (about ${s.avgSentenceWords} words each).`
    : s.avgSentenceWords <= 18 ? `Your sentences are medium length (about ${s.avgSentenceWords} words).`
    : `You write longer, explanatory sentences (about ${s.avgSentenceWords} words).`);
  out.push(s.avgPostWords < 80 ? `Your posts are short: around ${s.avgPostWords} words.` : `Your posts run around ${s.avgPostWords} words.`);
  if (s.shortLineShare >= 0.6) out.push("You break text into short lines with lots of white space.");
  if (s.questionOpeners >= 0.3) out.push("You often open with a question.");
  if (s.bulletShare >= 0.4) out.push("You like lists and bullet points.");
  out.push(s.emojiPerPost < 0.3 ? "You almost never use emoji." : s.emojiPerPost < 2 ? "You use the odd emoji." : "You use emoji freely.");
  out.push(s.hashtagsPerPost < 0.3 ? "You skip hashtags." : `You use about ${Math.round(s.hashtagsPerPost)} hashtags per post.`);
  if (s.firstPerson >= 3) out.push("You write personally, in the first person.");
  else if (s.firstPerson < 1) out.push("You rarely talk about yourself directly; you write about the topic.");
  if (s.topWords.length) out.push(`Words you come back to: ${s.topWords.slice(0, 6).join(", ")}.`);
  return out;
}

// ------------------------------------------------------------- guardrails
export const BANNED_PHRASES = [
  "in today's fast-paced world", "in today's digital age", "game-changer", "game changer", "delve", "delving",
  "unlock the power", "unleash", "elevate your", "navigate the complexities", "in the ever-evolving", "ever-changing landscape",
  "it's not just about", "let that sink in", "harness the power", "a testament to", "tapestry", "embark on a journey",
  "dive deep", "deep dive", "at the end of the day", "synergy", "paradigm shift", "revolutionize", "cutting-edge",
  "seamlessly", "supercharge", "level up your", "the secret sauce", "buckle up", "here's the kicker", "spoiler alert",
  "fast-paced", "landscape of", "realm of", "in conclusion", "moreover", "furthermore", "thrilled to announce",
];

/** Banned phrases, em-dash overuse, and numbers the user never gave us (claims to confirm).
 *  alsoKnown: the user's own source for this draft (e.g. what they say in the video), whose numbers are theirs. */
export function lintDraft(text: string, brain?: BrainData, alsoKnown = ""): string[] {
  const flags: string[] = [];
  const low = text.toLowerCase();
  for (const p of BANNED_PHRASES) if (low.includes(p)) flags.push(`Cliché: "${p}"`);
  const dashes = (text.match(/—/g) ?? []).length;
  if (dashes > 2) flags.push(`${dashes} em dashes. Readers see heavy em-dash use as AI writing.`);
  if (brain) {
    const known = JSON.stringify([brain.story, brain.wins, brain.opinions, brain.samples, brain.role, brain.company, alsoKnown]).toLowerCase().replace(/(\d),(?=\d)/g, "$1").replace(/(\d) (?=\d{3}\b)/g, "$1");
    const nums = new Set(text.match(/[$₹€£]?\d[\d,.]*\s?(%|x|k|m|million|crore|lakh|users|customers|years|months)?/gi) ?? []);
    for (const raw of nums) {
      const core = raw.replace(/[^\d.]/g, "").replace(/\.$/, "");
      if (core.length && !/^[0-9]$/.test(core) && !known.includes(core)) flags.push(`Check this number: "${raw.trim()}" is not in your Brain. Is it true?`);
    }
  }
  return flags;
}

/** Word-level edit distance as a share of the original (0 = untouched, 1 = rewritten). */
export function editShare(original: string, now: string): number {
  const a = original.split(/\s+/).filter(Boolean), b = now.split(/\s+/).filter(Boolean);
  if (!a.length) return 0;
  const prev = new Array(b.length + 1).fill(0).map((_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return Math.min(1, prev[b.length] / Math.max(a.length, b.length));
}

// ------------------------------------------------------------- dates
export function isoWeek(d = new Date()): string {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y = t.getUTCFullYear();
  const wk = Math.ceil(((t.getTime() - Date.UTC(y, 0, 1)) / 86400000 + 1) / 7);
  return `${y}-W${String(wk).padStart(2, "0")}`;
}

export function monthKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

/** Platform limits and formatting rules. */
export const PLATFORM_RULES: Record<string, { max: number; label: string; rules: string }> = {
  linkedin: { max: 3000, label: "LinkedIn", rules: "Hook in the first 2 lines (before 'see more', ~210 characters). Short paragraphs of 1-2 lines with blank lines between. 120-250 words. 0-3 hashtags at the end. No links in the body." },
  x: { max: 280, label: "X", rules: "One post, at most 280 characters. No hashtags unless the user uses them. One idea, said sharply." },
  thread: { max: 280, label: "X thread", rules: "5-8 posts, each at most 280 characters, separated by a line containing only ---. First post is the hook and promises what the thread delivers. Last post sums up and invites a follow." },
  instagram: { max: 2200, label: "Instagram", rules: "First line is the hook (it survives the '... more' cut). 60-150 words. Short lines. One clear ask. 3-5 relevant hashtags at the very end." },
  script: { max: 1200, label: "Video script", rules: "30-60 seconds spoken (75-150 words). Hook in the first sentence, then body, then a one-line CTA. Written to be said out loud: short sentences, contractions, no lists that only work on screen." },
};
