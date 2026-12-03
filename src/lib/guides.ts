// "How do I…?" answers that show, not tell: Pip opens the right page and lights up the exact control
// (elements carry data-pip="<target>"). Pure: used by Pip's router on the server.

export type Guide = {
  id: string;
  match: RegExp;
  href: string;                 // the page to open
  target: string;               // data-pip anchor to light up
  tip: string;                  // what Pip says next to it
  needs?: "draft" | "video";    // the control lives on a draft / video page
};

export const GUIDES: Guide[] = [
  { id: "colours", match: /\b(colou?rs?|accent|font|brand kit|brand style|look of my (posts|carousels))\b/, href: "/brain#kit", target: "brand-kit", tip: "Your brand kit: accent colour, background and font. Every carousel, quote card, caption and cover uses it. Or just tell me “make my colour blue”." },
  { id: "headshot", match: /\b(headshot|profile (photo|pic|picture)|my photo|my face|logo)\b/, href: "/brain#kit", target: "headshot", tip: "Upload your headshot and logo here. Or drop the photo into my chat and say “use this as my headshot”." },
  { id: "accounts", match: /\b(connect|link|add)\b.{0,20}\b(instagram|linkedin|x|twitter|tiktok|youtube|threads|accounts?|socials?)\b|\bconnected accounts\b/, href: "/calendar#accounts", target: "accounts", tip: "Connect each account here once. After that I post for you and pull the results in." },
  { id: "voice", match: /\b(my voice|sound like me|writing samples?|my (old |past )?posts|train)\b/, href: "/brain", target: "samples", tip: "Paste a few of your posts here (or drop a file into my chat and say “these are my posts”). Drafts copy your rhythm and words." },
  { id: "pillars", match: /\b(pillars?|topics? i (post|talk|write) about)\b/, href: "/brain", target: "pillars", tip: "Your 3 to 5 topics. Ideas and drafts stay on them." },
  { id: "ideas", match: /\b(new ideas|more ideas|get ideas|ideas board|what (should|do) i post)\b/, href: "/ideas", target: "new-ideas", tip: "Press this for a fresh set of ideas built from your Brain. Pick one to turn it into a post." },
  { id: "write", match: /\b(write|create|make|start)\b.{0,15}\b(post|thread|carousel|caption|script|quote card|draft)\b/, href: "/create", target: "new-draft", tip: "Pick the format, say what it's about, press Write it. Or ask me on the This week page." },
  { id: "approve", match: /\bapprove\b/, href: "/create", target: "approve", tip: "Read it, then Approve. Approved drafts can be scheduled or posted.", needs: "draft" },
  { id: "schedule", match: /\b(schedule|plan (my|the) (week|posts)|queue|calendar|when (to|should i) post)\b/, href: "/calendar", target: "autofill", tip: "Approved drafts wait here. “Fill the next slots” spreads them over your posting days, and you can drag them to another day." },
  { id: "schedule-draft", match: /\bschedule\b/, href: "/create", target: "schedule-draft", tip: "Pick a day and time, then press Schedule. Tick auto-post under Publish and I post it for you.", needs: "draft" },
  { id: "post", match: /\b(post (it )?now|publish|auto.?post)\b/, href: "/create", target: "publish", tip: "Pick the accounts and press Post now, or tick auto-post and schedule it.", needs: "draft" },
  { id: "export", match: /\b(export|download)\b.{0,20}\b(carousel|pdf|png|slides?|images?|quote( card)?)\b/, href: "/create", target: "export", tip: "Download the PDF for LinkedIn or the PNGs for Instagram here. They match the preview exactly.", needs: "draft" },
  { id: "record", match: /\b(record|teleprompter|film|camera)\b/, href: "/studio", target: "composer", tip: "Press + and choose “Record with teleprompter”, or drop a video into this box and say how you want it edited." },
  { id: "upload-video", match: /\b(upload|edit|make)\b.{0,15}\b(video|reel|clip|podcast|footage|short)s?\b/, href: "/studio", target: "composer", tip: "Drop your video into this box, say how you want it, and press Edit video. Or drop it into my chat from any page." },
  { id: "templates", match: /\b(templates?|edit styles?|promo|podcast clips)\b/, href: "/studio", target: "composer", tip: "15 ready-made edits. Tap the edit button in the box (it says Auto) to pick one, or let me pick from what you write." },
  { id: "download-video", match: /\b(download|save)\b.{0,15}\b(video|reel|clip|mp4)\b/, href: "/videos", target: "download", tip: "Download each format here (9:16, 4:5, 16:9).", needs: "video" },
  { id: "captions", match: /\b(captions?|subtitles?|transcript|misspel|wrong word|cut (a |some )?words?)\b/, href: "/videos", target: "transcript", tip: "Edit by text: click a word to cut it, or switch to Fix captions to correct a word.", needs: "video" },
  { id: "cover", match: /\b(cover|thumbnail)\b/, href: "/videos", target: "covers", tip: "Your cover in Reels, feed and YouTube shapes. Edit the title, then download.", needs: "video" },
  { id: "formats", match: /\b(formats?|aspect|9:16|4:5|16:9|square|vertical|landscape)\b/, href: "/videos", target: "formats", tip: "Switch between the formats here. Every edit applies to all of them.", needs: "video" },
  { id: "plan", match: /\b(my plan|which plan|the plan|free plan|pro plan|billing|upgrade|subscription|pricing|price|pay|cancel|credits?)\b/, href: "/settings", target: "plan", tip: "Your credits, what each thing costs, and the plans." },
  { id: "export-data", match: /\b(export|download)\b.{0,15}\b(my )?(data|everything|account)\b|\bdelete (my )?account\b/, href: "/settings", target: "your-data", tip: "Export everything as a file, or delete your account, here." },
  { id: "results", match: /\b(analytics|results|stats|views|followers|what('s| is) working|performance)\b/, href: "/analytics", target: "analytics", tip: "Results from your connected accounts, and what's working best." },
];

const HOWTO = /^(how (do|can|should) i|how to|where (is|are|do|can|'s)|where'?s|i (can'?t|cannot|don'?t know how to) (find|see|get|figure)|show me how|help me (find|with)|what do i (press|click)|how does .* work|i'?m stuck)/;

/** A "how do I…" question that one of the guides answers, or null. The page breaks ties ("where's the download?"). */
export function guideFor(message: string, path = ""): Guide | null {
  const t = message.toLowerCase().trim();
  if (!HOWTO.test(t)) return null;
  const byId = (id: string) => GUIDES.find((x) => x.id === id)!;
  if (/\b(download|save|export)\b/.test(t) && !/\b(data|account|everything)\b/.test(t)) {
    if (path.startsWith("/videos/")) return byId("download-video");
    if (path.startsWith("/create/")) return byId("export");
  }
  if (path.startsWith("/create/") && /\bschedul/.test(t)) return byId("schedule-draft");
  // the more specific guides are listed first in matching order
  const order = ["export-data", "download-video", "export", "headshot", "accounts", "captions", "cover", "formats", "templates", "record", "upload-video", "approve", "post", "plan", "schedule", "voice", "pillars", "colours", "ideas", "write", "results"];
  for (const id of order) {
    const g = GUIDES.find((x) => x.id === id)!;
    if (g.match.test(t)) return g;
  }
  return null;
}

// ------------------------------------------------------------- settings Pip changes itself

const COLOURS: Record<string, string> = {
  blue: "#3f5ef5", navy: "#1e3a8a", "sky blue": "#38bdf8", red: "#ef4444", green: "#22c55e", lime: "#e8ff59", chartreuse: "#e8ff59", yellow: "#facc15",
  orange: "#f97316", pink: "#ec4899", purple: "#8b5cf6", violet: "#8b5cf6", teal: "#14b8a6", cyan: "#06b6d4", gold: "#d4a017", mint: "#5eead4", coral: "#ff6f61",
  white: "#ffffff", black: "#111114",
};
const STYLE: [RegExp, "karaoke" | "bold_pop" | "hormozi" | "boxed" | "minimal"][] = [[/karaoke/, "karaoke"], [/\b(hormozi|big words?|word by word)\b/, "hormozi"], [/\bbox(ed)?\b/, "boxed"], [/\bminimal\b/, "minimal"], [/\bbold\b/, "bold_pop"]];

export type KitChange = { kit: { accent?: string; background?: string; font?: "condensed" | "serif" | "sans"; captionStyle?: (typeof STYLE)[number][1]; intro?: boolean; outro?: boolean; lowerThird?: boolean }; said: string[] };

/** "make my brand colour blue", "use a serif font", "always use karaoke captions", "turn off the intro card on every video". */
export function kitChange(message: string): KitChange | null {
  const t = ` ${message.toLowerCase()} `;
  if (!/\b(make|change|set|switch|use|turn|update|want|prefer|always|never|from now on|by default)\b/.test(t)) return null;
  const kit: KitChange["kit"] = {};
  const said: string[] = [];
  const hex = t.match(/#[0-9a-f]{6}\b/)?.[0];
  const named = Object.keys(COLOURS).sort((a, b) => b.length - a.length).find((c) => new RegExp(`\\b${c}\\b`).test(t));
  const colour = hex ?? (named ? COLOURS[named] : undefined);
  if (/\bbackground\b/.test(t)) {
    const bg = colour ?? (/\b(dark|black)\b/.test(t) ? "#0b0b0d" : /\b(light|white|cream)\b/.test(t) ? "#f6f5f1" : undefined);
    if (bg) { kit.background = bg; said.push(`background ${named ?? bg}`); }
  } else if (/\b(colou?rs?|accent)\b/.test(t) && colour) { kit.accent = colour; said.push(`accent colour ${named ? `${named} (${colour})` : colour}`); }
  if (/\b(font|typeface|headlines?|type)\b/.test(t)) {
    const f = /\bserif\b/.test(t) && !/\bsans\b/.test(t) ? "serif" : /\bsans\b/.test(t) ? "sans" : /\b(condensed|bold|impact|tall)\b/.test(t) ? "condensed" : null;
    if (f) { kit.font = f; said.push(`${f} font`); }
  }
  const always = /\b(always|by default|default|every (video|reel)|all (my )?(videos|reels)|from now on|my videos)\b/.test(t);
  if (always && /\bcaptions?\b/.test(t)) {
    const st = STYLE.find(([re]) => re.test(t));
    if (st) { kit.captionStyle = st[1]; said.push(`${st[1].replace("_", " ")} captions on every video`); }
  }
  if (always) {
    const off = /\b(no|off|remove|without|never|hide|disable|stop)\b/.test(t);
    if (/\bintro\b/.test(t)) { kit.intro = !off; said.push(`intro card ${off ? "off" : "on"}`); }
    if (/\b(outro|end card)\b/.test(t)) { kit.outro = !off; said.push(`end card ${off ? "off" : "on"}`); }
    if (/\b(lower.?third|name tag|name card|my name)\b/.test(t)) { kit.lowerThird = !off; said.push(`name card ${off ? "off" : "on"}`); }
  }
  return said.length ? { kit, said } : null;
}
