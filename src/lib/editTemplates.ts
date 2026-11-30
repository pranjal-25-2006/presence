// Ready-made edits ("skills") for founders. Each one picks the engine recipe, the inputs it needs, the
// formats it suits and a starting edit plan; the user's prompt then adjusts it. Pure: used by the Studio,
// the API and Pip (to pick a template from a plain-words request).
import type { VideoPlan } from "@/lib/videoPlan";

export type EditKind = "talking_pro" | "clips" | "ugc" | "promo" | "launch" | "montage" | "travel";
export type DetailField = "name" | "offer" | "points" | "cta" | "handle" | "title";

export type EditTemplate = {
  id: string;
  name: string;
  tagline: string;
  bestFor: string;
  icon: string;               // Solar icon name (Iconify)
  kind: EditKind;
  input: "record" | "one" | "long" | "many";   // record or upload one take / one long video / several clips
  reference?: boolean;        // asks for a reel to copy
  details?: DetailField[];
  formats: string[];
  plan: Partial<VideoPlan>;
  example: string;            // an example prompt
  group: "Talking" | "Clips" | "Marketing" | "Story";
  match: RegExp;              // how Pip recognises it in a request
};

export const TEMPLATES: EditTemplate[] = [
  {
    id: "talking-head-pro", name: "Talking Head Pro", group: "Talking", icon: "solar:user-speak-rounded-linear",
    tagline: "Your weekly video, polished and on-brand", bestFor: "Weekly LinkedIn and Instagram videos",
    kind: "talking_pro", input: "record", formats: ["4:5", "9:16"],
    plan: { captionStyle: "karaoke", music: "chill", pace: "normal", zoom: true, studioSound: true, look: "clean", lowerThird: true, outro: true },
    example: "keep it natural, karaoke captions, end with my CTA", match: /\b(talking head|weekly video|to camera)\b/,
  },
  {
    id: "hook-short", name: "Hook-first Short", group: "Talking", icon: "solar:bolt-linear",
    tagline: "Fast, punchy, built to stop the scroll", bestFor: "Reels, Shorts, TikTok",
    kind: "talking_pro", input: "record", formats: ["9:16"],
    plan: { captionStyle: "hormozi", music: "hype", pace: "tight", targetSeconds: 40, zoom: true, emojis: true, sfx: true, look: "punchy" },
    example: "energetic, under 40 seconds, hook: Stop hiring fast", match: /\b(viral|short|reel|tiktok|hook.?first|punchy)\b/,
  },
  {
    id: "linkedin-thought", name: "LinkedIn Thought Leader", group: "Talking", icon: "solar:case-round-linear",
    tagline: "Calm, credible, no gimmicks", bestFor: "LinkedIn feed, B2B audiences",
    kind: "talking_pro", input: "record", formats: ["4:5", "1:1"],
    plan: { captionStyle: "boxed", music: "chill", pace: "normal", emojis: false, sfx: false, pictures: false, zoom: true, look: "clean", lowerThird: true },
    example: "professional, boxed captions, no emojis", match: /\b(linkedin|thought leader|professional|b2b|credible)\b/,
  },
  {
    id: "founder-story", name: "Founder Story", group: "Story", icon: "solar:book-bookmark-linear",
    tagline: "Your journey, told like a short film", bestFor: "Origin stories, milestones, lessons",
    kind: "talking_pro", input: "record", formats: ["4:5", "9:16"],
    plan: { captionStyle: "minimal", music: "cinematic", pace: "relaxed", emojis: false, sfx: false, zoom: false, look: "film", intro: true, outro: true },
    example: "cinematic, film look, let the pauses breathe", match: /\b(story|journey|origin|how i started|milestone)\b/,
  },
  {
    id: "how-to", name: "Tutorial / How-to", group: "Talking", icon: "solar:checklist-minimalistic-linear",
    tagline: "Clear steps with number cards", bestFor: "Teaching, frameworks, explainers",
    kind: "talking_pro", input: "record", formats: ["4:5", "16:9"],
    plan: { captionStyle: "boxed", music: "chill", pace: "normal", broll: true, pictures: true, emojis: false, zoom: true, look: "clean" },
    example: "clear and calm, show the numbers on screen", match: /\b(tutorial|how.?to|explain|explainer|framework|steps|teach)\b/,
  },
  {
    id: "quick-tip", name: "20-second Tip", group: "Talking", icon: "solar:lightbulb-bolt-linear",
    tagline: "One idea, said fast", bestFor: "Daily tips, quick takes",
    kind: "talking_pro", input: "record", formats: ["9:16", "1:1"],
    plan: { captionStyle: "bold_pop", music: "upbeat", pace: "tight", targetSeconds: 25, zoom: true, look: "punchy" },
    example: "under 25 seconds, bold captions", match: /\b(tip|quick|daily)\b/,
  },
  {
    id: "hiring", name: "We're Hiring", group: "Marketing", icon: "solar:users-group-rounded-linear",
    tagline: "A role announcement people share", bestFor: "Job posts, team growth",
    kind: "talking_pro", input: "record", formats: ["4:5", "9:16"],
    plan: { captionStyle: "bold_pop", music: "upbeat", pace: "tight", hook: "We're hiring", zoom: true, look: "warm", outro: true },
    example: "upbeat, hook: We're hiring a founding engineer", match: /\b(we'?re hiring|now hiring|hiring (a|an|for|our)|job (post|opening|ad)|open role|join (us|our team)|recruiting)\b/,
  },
  {
    id: "podcast-clips", name: "Podcast → Clips", group: "Clips", icon: "solar:microphone-3-linear",
    tagline: "The best 3–10 moments, captioned", bestFor: "Podcasts, interviews, long chats",
    kind: "clips", input: "long", formats: ["9:16", "1:1"],
    plan: { captionStyle: "karaoke", music: "none", pace: "normal", clips: 5, zoom: true, studioSound: true, look: "clean" },
    example: "5 clips under 60 seconds, karaoke captions", match: /\b(podcast|interview|episode|long video|clips)\b/,
  },
  {
    id: "talk-highlights", name: "Talk / Webinar Highlights", group: "Clips", icon: "solar:presentation-graph-linear",
    tagline: "Stage moments that make you look like the expert", bestFor: "Keynotes, panels, webinars",
    kind: "clips", input: "long", formats: ["9:16", "4:5", "16:9"],
    plan: { captionStyle: "minimal", music: "cinematic", pace: "normal", clips: 4, targetSeconds: 60, emojis: false, look: "film" },
    example: "4 clips, cinematic, minimal captions", match: /\b(webinar|keynote|talk|panel|conference talk|speech|stage)\b/,
  },
  {
    id: "ugc-ad", name: "UGC / Testimonial Ad", group: "Marketing", icon: "solar:chat-round-like-linear",
    tagline: "A customer or you, selling honestly", bestFor: "Ads, testimonials, reviews",
    kind: "ugc", input: "record", details: ["cta", "handle"], formats: ["9:16", "4:5"],
    plan: { captionStyle: "hormozi", music: "upbeat", pace: "tight", zoom: true, look: "punchy", outro: false },
    example: "punchy, end with 'Try it free'", match: /\b(ugc|testimonial|review|ad|advert|customer)\b/,
  },
  {
    id: "product-promo", name: "Product Promo", group: "Marketing", icon: "solar:box-minimalistic-linear",
    tagline: "Your footage cut to the beat, with the offer", bestFor: "Product shots, demos, offers",
    kind: "promo", input: "many", details: ["name", "offer", "points", "cta", "handle"], formats: ["9:16", "4:5"],
    plan: { music: "upbeat" }, example: "upbeat, show the offer at the end", match: /\b(promo|product|offer|sale|demo reel)\b/,
  },
  {
    id: "launch", name: "Launch Announcement", group: "Marketing", icon: "solar:rocket-2-linear",
    tagline: "Build hype for what's coming", bestFor: "Launches, new features, waitlists",
    kind: "launch", input: "many", details: ["name", "points", "cta", "handle"], formats: ["9:16", "4:5", "16:9"],
    plan: { music: "hype" }, example: "hype, coming soon on the 1st", match: /\b(launch|announce|announcement|coming soon|waitlist|release)\b/,
  },
  {
    id: "event-recap", name: "Event Recap", group: "Story", icon: "solar:confetti-minimalistic-linear",
    tagline: "Your best shots, cut to music", bestFor: "Conferences, meetups, offsites",
    kind: "montage", input: "many", details: ["title"], formats: ["9:16", "4:5"],
    plan: { music: "upbeat" }, example: "upbeat recap of our offsite", match: /\b(recap|event|meetup|offsite|conference|montage|highlights reel)\b/,
  },
  {
    id: "day-in-life", name: "Day in the Life", group: "Story", icon: "solar:sun-fog-linear",
    tagline: "Behind the scenes, vlog style", bestFor: "BTS, vlogs, travel, team days",
    kind: "travel", input: "many", details: ["title"], formats: ["9:16"],
    plan: { music: "chill" }, example: "chill, a day building the company", match: /\b(day in (the|my) life|bts|behind the scenes|vlog|travel|trip)\b/,
  },
  {
    id: "copy-reference", name: "Copy a Reference", group: "Talking", icon: "solar:copy-linear",
    tagline: "Match the pace and colour of a reel you love", bestFor: "When you've seen the style you want",
    kind: "talking_pro", input: "record", reference: true, formats: ["9:16", "4:5"],
    plan: { zoom: true, studioSound: true }, example: "same pacing and colour as the reference", match: /\b(reference|like this (reel|video)|same style|copy (the|this) style|inspo|inspiration)\b/,
  },
];

export const templateById = (id?: string | null) => TEMPLATES.find((t) => t.id === id);

/** Picks the template a plain-words request is about (first match in list order; talking head by default). */
export function templateFor(text: string): EditTemplate {
  const t = text.toLowerCase();
  // specific intents first, the general talking-head match last
  const order = ["copy-reference", "podcast-clips", "talk-highlights", "ugc-ad", "product-promo", "launch", "event-recap", "day-in-life", "hiring", "founder-story", "how-to", "quick-tip", "hook-short", "linkedin-thought", "talking-head-pro"];
  for (const id of order) {
    const tpl = templateById(id)!;
    if (tpl.match.test(t)) return tpl;
  }
  return TEMPLATES[0];
}

export const DETAIL_LABEL: Record<DetailField, { label: string; placeholder: string }> = {
  name: { label: "Product or brand name", placeholder: "Loopwork" },
  offer: { label: "Offer", placeholder: "20% off this week" },
  points: { label: "Up to 3 key points (one per line)", placeholder: "Hire in 7 days\nNo agency fees\nBuilt for founders" },
  cta: { label: "Call to action", placeholder: "Try it free" },
  handle: { label: "Handle or website", placeholder: "@loopwork" },
  title: { label: "Title on screen", placeholder: "Offsite 2026" },
};

/** Details typed straight into the prompt: "product: Loopwork, offer: 20% off, cta: Try it free, @loopwork". */
export function detailsFromBrief(text: string): Partial<Record<DetailField, string>> {
  const out: Partial<Record<DetailField, string>> = {};
  const grab = (keys: string) => {
    const m = text.match(new RegExp(String.raw`\b(?:${keys})\s*(?::|=|\bis\b)\s*(?:"([^"\n]{1,60})"|“([^”\n]{1,60})”|([^,;\n]{1,60}?))(?=\s*(?:[,;\n]|\.\s|\.?$))`, "i"));
    return (m?.[1] ?? m?.[2] ?? m?.[3])?.trim() || undefined;
  };
  const name = grab("product name|product|brand|called");
  const offer = grab("offer|deal|discount");
  const cta = grab("cta|call to action") ?? text.match(/\bend (?:with|on)\s*(?:"([^"\n]{1,60})"|“([^”\n]{1,60})”|'([^'\n]{1,60})')/i)?.slice(1).find(Boolean);
  const title = grab("on.?screen title|title");
  const handle = text.match(/(?:^|\s)(@[\w.]{2,30})/)?.[1] ?? text.match(/\b([\w-]+\.(?:com|io|ai|co|app|in|dev))\b/i)?.[1];
  if (name) out.name = name;
  if (offer) out.offer = offer;
  if (cta) out.cta = cta;
  if (title) out.title = title;
  if (handle) out.handle = handle;
  return out;
}
