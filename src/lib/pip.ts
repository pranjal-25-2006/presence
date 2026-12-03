// Pip: the assistant behind every prompt box. Understands a request (AI when connected, rules otherwise),
// does it, and answers in one or two plain sentences with what changed and where to look.
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { ActionError, autofill, editDraft, editVideo, generateIdeas, paid, saveIdeas } from "@/lib/actions";
import { aiChatOnce, aiEnabled, aiRoute, PIP_INTENTS, type ChatFile } from "@/lib/ai";
import { excerpt, mineIdeas, postsFrom, type LoadedAttachment } from "@/lib/attachments";
import { analyzeVoice, isoWeek, type BrainData } from "@/lib/brain";
import { KIND_LABEL } from "@/lib/client";
import { templateFor } from "@/lib/editTemplates";
import { GUIDES, guideFor, kitChange } from "@/lib/guides";
import { createDraft } from "@/lib/create";
import { createVideoPost } from "@/lib/videoPost";
import { PublishError, publishDraft } from "@/lib/publish";
import { LimitError, Me, PlanId, saveBrain } from "@/lib/server";
import { putFile } from "@/lib/files";

export type PipContext = { path: string; draftId?: string; projectId?: string; clip?: number };
export type PipAction = { type: "navigate"; href: string } | { type: "refresh" } | { type: "brief"; text: string } | { type: "highlight"; target: string; text: string } | { type: "tour" };
export type PipResult = { reply: string; mood: "happy" | "thinking" | "idle" | "talk"; actions: PipAction[]; intent: string };

type Intent = (typeof PIP_INTENTS)[number];
export type Route = {
  intent: Intent | "guide" | "settings" | "tour" | "autopilot"; autopilot?: "on" | "off" | "draft" | "approve"; guide?: string; kind?: string | null; topic?: string | null; instruction?: string | null; when?: string | null;
  perWeek?: number | null; brainField?: string | null; page?: string | null;
};

const PAGES: Record<string, string> = { home: "/home", ideas: "/ideas", create: "/create", studio: "/studio", videos: "/videos", calendar: "/calendar", analytics: "/analytics", brain: "/brain", settings: "/settings" };
const KINDS: [RegExp, string][] = [
  [/\bthread\b/, "thread"], [/\bcarousel|slides?\b/, "carousel"], [/\bquote( card)?\b/, "quote"], [/\b(script|video script)\b/, "script"],
  [/\b(instagram|insta|ig)\b/, "instagram"], [/\b(tweet|x post|twitter)\b/, "x"], [/\b(linkedin|post)\b/, "linkedin"],
];

const after = (t: string, re: RegExp) => t.match(re)?.[1]?.trim().replace(/[.?!]+$/, "");

/** Understands the common requests without AI. */
export function ruleRoute(message: string, ctx: PipContext): Route {
  {
    const t0 = message.toLowerCase();
    if (/\b(turn|switch) off (the )?autopilot\b|\bautopilot off\b|\bstop (the )?autopilot\b/.test(t0)) return { intent: "autopilot", autopilot: "off" };
    if (/\bapprove (all|everything|the week|my week|this week|the whole week)\b/.test(t0)) return { intent: "autopilot", autopilot: "approve" };
    if (/\b(turn|switch) on (the )?autopilot\b|\bautopilot on\b|\b(start|enable) (the )?autopilot\b/.test(t0)) return { intent: "autopilot", autopilot: "on" };
    if (/\b(draft|write) (my|the|this) (whole )?week\b|\b(draft|write) (my|the) posts for (the|this) week\b|\bautopilot\b/.test(t0)) return { intent: "autopilot", autopilot: "draft" };
  }
  if (/^(a |the )?tour\??$|\b(show me around|give me a (quick )?tour|take me on a tour|(start|restart|replay) the tour|walk me through (the app|presence|everything)|how does (this app|presence|the app) work|where do i (start|begin)|(i'?m|i am) new (here|to (this|presence)))\b/i.test(message.trim())) return { intent: "tour" };
  const g = guideFor(message, ctx.path);
  if (g) return { intent: "guide", guide: g.id };
  if (kitChange(message)) return { intent: "settings" };
  const t = message.toLowerCase().trim();
  const topic = after(message, /\b(?:about|on|around|for)\s+(.{3,160})$/i);

  if (/^(help|what can you do|\?)$/.test(t) || /\bwhat can (you|pip) do\b/.test(t)) return { intent: "help" };
  // questions and open-ended asks are a conversation, not an action
  const question = /\?\s*$/.test(t) || /^(how|what|why|when|where|who|which|should|can|could|would|is|are|do|does|did|will|tell me|explain|help me (think|understand|decide)|thoughts on|any (tips|advice)|brainstorm|compare)\b/.test(t);
  if (question && !/^(can|could|would) you (write|make|draft|create|schedule|post|edit|record|turn)\b/.test(t)) return { intent: "chat", topic: message };
  const nav = t.match(/^(?:go to|open|show( me)?|take me to)\s+(?:the\s+|my\s+)?(home|ideas|create|drafts|studio|videos|calendar|analytics|brain|brand brain|settings)\b/);
  if (nav) return { intent: "navigate", page: nav[2] === "drafts" ? "create" : nav[2] === "brand brain" ? "brain" : nav[2] };

  // remember things about me
  const pillar = after(message, /\b(?:i (?:also )?(?:talk|post|write|want to be known) (?:about|for)|add (?:a )?(?:pillar|topic)[: ]+)\s*(.{3,120})$/i);
  if (pillar) return { intent: "brain_add", brainField: "pillars", topic: pillar };
  const opinion = after(message, /\b(?:my (?:hot )?take(?: is)?|i believe(?: that)?|remember (?:that )?i think|my opinion(?: is)?)[: ]+(.{5,300})$/i);
  if (opinion) return { intent: "brain_add", brainField: "opinions", topic: opinion };
  const win = after(message, /\b(?:remember (?:that )?|add (?:a )?win[: ]+|a win[: ]+)((?:i|we) (?:won|lost|learned|grew|hit|launched|raised|closed|hired|shipped).{3,300})$/i);
  if (win) return { intent: "brain_add", brainField: "wins", topic: win };

  if (/\bideas?\b/.test(t) && (/\b(give|get|new|more|need|some|fresh|brainstorm)\b/.test(t) || /^(\d+\s+)?ideas?\b|\bideas? (from|about|on|for)\b/.test(t))) return { intent: "ideas", topic: topic ?? null };
  if (/\b(record|film|shoot|new video|make a (video|reel)|edit (my|a|this) (video|podcast|clips?|footage)|podcast|promo video|launch video|recap|testimonial)\b/.test(t) && !ctx.projectId) return { intent: "video_new", topic: message };
  const perWeek = t.match(/(\d)\s*(?:x|times|posts?)\s*(?:a|per)\s*week/);
  const cadence = perWeek ? +perWeek[1] : /\bevery ?weekday\b/.test(t) ? 5 : /\b(daily|every ?day)\b/.test(t) && /\bpost/.test(t) ? 7 : null;
  if (cadence || /\b(fill|plan|schedule) (my|the|this) (week|queue|calendar)\b/.test(t) || /\bschedule (my|all|the) approved\b/.test(t)) return { intent: "autofill", perWeek: cadence };

  if (/\b(write|draft|create|make|turn (this|it) into)\b/.test(t)) {
    const kind = KINDS.find(([re]) => re.test(t))?.[1];
    if (kind) return { intent: "write", kind, topic: topic ?? (ctx.draftId ? null : message) };
  }
  // on a video: "post this clip", "schedule this video for Friday" make it a post
  if (ctx.projectId && !ctx.draftId && /\b(post|publish|share|upload|schedule)\b.{0,25}\b(this|it|clip|video|reel|short)\b/.test(t)) {
    return /\bschedule\b/.test(t) ? { intent: "schedule_draft", when: parseWhen(t) } : { intent: "post_now" };
  }
  if (ctx.draftId) {
    if (/^(approve|looks good|ship it|lgtm)\b/.test(t)) return { intent: "approve" };
    if (/\bpost (it|this)? ?now\b|\bpublish (it|this)? ?now\b/.test(t)) return { intent: "post_now" };
    if (/\bschedule\b/.test(t)) return { intent: "schedule_draft", when: parseWhen(t) };
    return { intent: "edit_draft", instruction: message };
  }
  if (ctx.projectId) return { intent: "video_edit", instruction: message };
  if (ctx.path.startsWith("/studio")) return { intent: "video_new", topic: message };
  if (ctx.path.startsWith("/ideas")) return { intent: "ideas", topic: message };
  const kind = KINDS.find(([re]) => re.test(t))?.[1];
  if (kind) return { intent: "write", kind, topic: topic ?? message };
  return { intent: "write", kind: "linkedin", topic: message };
}

/** "tomorrow 9am", "friday", "monday at 6pm" -> ISO; unknown -> null (then the suggested slot is used). */
export function parseWhen(t: string): string | null {
  const now = new Date();
  const d = new Date(now);
  const days = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
  let set = false;
  if (/\btomorrow\b/.test(t)) { d.setDate(d.getDate() + 1); set = true; }
  else if (/\btoday\b/.test(t)) set = true;
  else {
    const i = days.findIndex((x) => t.includes(x));
    if (i >= 0) { d.setDate(d.getDate() + ((i - d.getDay() + 7) % 7 || 7)); set = true; }
  }
  const tm = t.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/);
  if (tm && (tm[3] || tm[2] || set)) {
    let h = +tm[1];
    if (tm[3] === "pm" && h < 12) h += 12;
    if (tm[3] === "am" && h === 12) h = 0;
    if (h <= 23) { d.setHours(h, tm[2] ? +tm[2] : 0, 0, 0); set = true; }
  } else if (set) d.setHours(9, 0, 0, 0);
  return set && d > now ? d.toISOString() : null;
}

const HELP = "I can write posts, threads, carousels, quote cards and video scripts; give you ideas on any topic; edit the draft or video you're looking at in plain words; approve, schedule or post it; fill your week's queue; start a new video; and remember things about you. Try: “write a carousel about hiring your first 10 people”.";

/** What the user wants: AI when connected, rules otherwise. */
export async function routeOf(me: Me, brain: BrainData, msg: string, ctx: PipContext): Promise<Route> {
  let route: Route = ruleRoute(msg, ctx);
  // showing where things are and changing simple settings never need AI
  if (route.intent === "guide" || route.intent === "settings" || route.intent === "tour" || route.intent === "autopilot") return route;
  if (aiEnabled()) {
    try {
      const draft = ctx.draftId ? await db.query.draft.findFirst({ where: and(eq(schema.draft.id, ctx.draftId), eq(schema.draft.userId, me.id)) }) : null;
      const where = `page ${ctx.path}${draft ? `, looking at a ${KIND_LABEL[draft.kind]} titled "${draft.title}"` : ""}${ctx.projectId ? ", looking at an edited video" : ""}`;
      route = await aiRoute(me.id, brain, msg, where);
    } catch { /* rules are good enough */ }
  }
  return route;
}

/** Attached files for the AI: document text, images as base64. */
export function chatFiles(files: LoadedAttachment[]): ChatFile[] {
  return files.map((f) => ({ name: f.name, kind: f.kind, mime: f.mime, text: f.kind === "doc" ? excerpt(f) : "", data: f.kind === "image" ? f.data?.toString("base64") : undefined }));
}

export const FILE_HELP = "With a file attached I can: write a post from it (“write a LinkedIn post from this”), pull ideas out of it (“ideas from this”), learn your voice from past posts (“these are my posts”), or use a photo as your headshot or logo.";

/** Messages that ask for something to be done with an attached file (not a question about it). */
export const fileAction = (msg: string) => /\b(logo|headshot|profile (photo|pic|picture)|my (photo|picture|pic|face)|samples?|my (old |past |previous |best )?(posts|writing)|my (voice|style)|about me|my story|bio|remember|ideas?|mine|write|draft|post|thread|carousel|caption|script)\b/i.test(msg);

/** What Pip does with attached files. Returns null when the message is a normal request that just has files along. */
async function withFiles(me: Me, brain: BrainData, plan: PlanId, msg: string, route: Route, files: LoadedAttachment[]): Promise<PipResult | null> {
  const t = msg.toLowerCase();
  const docs = files.filter((f) => f.kind === "doc");
  const imgs = files.filter((f) => f.kind === "image");
  const text = docs.map((d) => d.text).join("\n\n");

  // photos: brand assets
  const asset = /\blogo\b/.test(t) ? "logo" : /\b(headshot|profile (photo|pic|picture)|my (photo|picture|pic|face)|photo of me)\b/.test(t) ? "headshot" : null;
  if (imgs.length && asset) {
    const img = imgs[0];
    if (!["png", "jpg", "jpeg", "webp"].includes(img.ext)) return { reply: "Use a PNG, JPG or WebP image for that.", mood: "thinking", actions: [], intent: "brain_add" };
    const name = `${asset}-${Date.now()}.${img.ext === "jpeg" ? "jpg" : img.ext}`;
    if (!img.data) return { reply: "I couldn't read that image. Try attaching it again.", mood: "thinking", actions: [], intent: "brain_add" };
    await putFile(me.id, name, img.data, img.mime);
    brain.kit[asset] = name;
    await saveBrain(me, brain);
    return { reply: asset === "headshot" ? "Saved as your headshot. It now appears on quote cards, carousels, covers and your end card." : "Saved as your logo. It now appears on your carousels and cards.", mood: "happy", actions: [{ type: "refresh" }], intent: "brain_add" };
  }

  // documents: learn the voice from past posts
  if (docs.length && /\b(samples?|my (old |past |previous |best )?(posts|writing|newsletters?|articles?)|my (voice|style)|how i write|write like me|learn (from|my))\b/.test(t)) {
    const posts = postsFrom(text);
    if (!posts.length) return { reply: "I couldn't find posts in that file. Put a blank line or --- between posts.", mood: "thinking", actions: [], intent: "brain_add" };
    brain.samples = [...brain.samples, ...posts].slice(-30);
    const local = analyzeVoice(brain.samples);
    const aiVoice = brain.voice.by && brain.voice.by !== "local analysis";
    brain.voice = { ...brain.voice, stats: local.stats, summary: aiVoice ? brain.voice.summary : local.summary, by: aiVoice ? brain.voice.by : local.by, updatedAt: local.updatedAt };
    await saveBrain(me, brain);
    return { reply: `Learned from ${posts.length} of your posts. They're in your brand profile as writing samples, and every draft now copies your rhythm and words.`, mood: "happy", actions: [{ type: "refresh" }], intent: "brain_add" };
  }
  if (docs.length && /\b(about me|my story|my bio|bio|remember (this|it))\b/.test(t)) {
    brain.story = [brain.story, excerpt(docs[0], 2000)].filter(Boolean).join("\n");
    await saveBrain(me, brain);
    return { reply: "Added that to your story in your brand profile. It shapes your next ideas and drafts.", mood: "happy", actions: [{ type: "refresh" }], intent: "brain_add" };
  }

  // documents: ideas from it
  if (docs.length && (route.intent === "ideas" || /\b(ideas?|mine|topics|content from)\b/.test(t))) {
    if (aiEnabled() && text.length >= 200) {
      const r = await generateIdeas(me, brain, route.topic ?? "", `Base every idea on this document from the user (their own material; use its facts, never invent):\n${text.slice(0, 40000)}`);
      return { reply: `I pulled ${r.ideas.length} ideas out of “${docs[0].name}” and added them to this week's board.`, mood: "happy", actions: [{ type: "navigate", href: "/ideas" }, { type: "refresh" }], intent: "ideas" };
    }
    const seeds = mineIdeas(text, brain.pillars);
    if (!seeds.length) return { reply: "I couldn't find strong lines in that file to build ideas from. Try a longer document, notes or a transcript.", mood: "thinking", actions: [], intent: "ideas" };
    await saveIdeas(me.id, seeds, "mined");
    return { reply: `I pulled ${seeds.length} ideas from the strongest lines in “${docs[0].name}” and added them to this week's board.`, mood: "happy", actions: [{ type: "navigate", href: "/ideas" }, { type: "refresh" }], intent: "ideas" };
  }

  // documents: write from it
  if (docs.length && route.intent === "write") {
    const kind = route.kind ?? "linkedin";
    const vague = !route.topic || /^(from |about |on )?(this|it|that|the (file|doc|document|attachment|pdf|notes?))\b/i.test(route.topic.trim()) || route.topic.trim().length < 8;
    const best = mineIdeas(text, brain.pillars, 1)[0];
    const topic = vague ? (best?.title ?? docs[0].name.replace(/\.\w+$/, "")) : route.topic!;
    const idea = {
      title: topic.slice(0, 120), hook: best?.hook ?? topic, type: best?.type ?? "lesson", pillar: best?.pillar ?? brain.pillars[0] ?? "",
      angle: aiEnabled() ? `${vague ? "" : topic + "\n\n"}Write it from this source material, the user's own document “${docs[0].name}”. Use its facts and words; never invent numbers:\n${text.slice(0, 12000)}` : (best?.angle ?? topic),
    };
    const id = await createDraft(me, brain, plan, kind, idea);
    const label = (KIND_LABEL[kind] ?? kind).replace(/^(LinkedIn|Instagram|X)|^\w/, (w) => (["LinkedIn", "Instagram", "X"].includes(w) ? w : w.toLowerCase()));
    return { reply: `Done: I wrote ${/^[aeiouAEIOUX]/.test(label) ? "an" : "a"} ${label} from “${docs[0].name}”.${aiEnabled() ? "" : " Without AI it's a template around your strongest line; fill in the [brackets]."}`, mood: "happy", actions: [{ type: "navigate", href: `/create/${id}` }], intent: "write" };
  }

  // anything else about the files: a question (needs AI), or explain what's possible
  if (route.intent === "chat" || route.intent === "help") {
    if (!aiEnabled()) return { reply: `To answer questions about a file I need AI writing, which isn't switched on yet. ${FILE_HELP}`, mood: "thinking", actions: [], intent: "chat" };
    return { reply: await paid(me.id, "chat", "file question", () => aiChatOnce(me.id, brain, msg, chatFiles(files))), mood: "talk", actions: [], intent: "chat" };
  }
  return null;
}

export async function runPip(me: Me, brain: BrainData, plan: PlanId, message: string, ctx: PipContext, given?: Route, files: LoadedAttachment[] = []): Promise<PipResult> {
  const msg = message.trim().slice(0, 1000);
  if (!msg) return { reply: "Tell me what you need. " + HELP, mood: "idle", actions: [], intent: "help" };
  const route = given ?? (await routeOf(me, brain, msg, ctx));

  try {
    if (files.length) {
      const r = await withFiles(me, brain, plan, msg, route, files);
      if (r) return r;
    }
    switch (route.intent) {
      case "autopilot": {
        const { approveWeek, draftWeek, setAutopilot } = await import("@/lib/autopilot");
        if (route.autopilot === "off") {
          await setAutopilot(me, brain, false);
          return { reply: "Autopilot is off. I won't draft your week on Mondays any more; turn it back on from Home.", mood: "idle", actions: [{ type: "refresh" }], intent: "autopilot" };
        }
        if (route.autopilot === "approve") {
          const r = await approveWeek(me, plan);
          if (!r.approved) return { reply: "Nothing from autopilot is waiting for approval this week. Say \"draft my week\" and I'll write it.", mood: "idle", actions: [], intent: "autopilot" };
          return { reply: `Approved ${r.approved}. ${r.autoPost ? "They'll post themselves on the day." : "They're scheduled on the calendar; connect your accounts on the Post page to post automatically."}`, mood: "happy", actions: [{ type: "navigate", href: "/calendar" }, { type: "refresh" }], intent: "autopilot" };
        }
        if (route.autopilot === "on") await setAutopilot(me, brain, true);
        const r = await draftWeek(me, brain, plan);
        brain.autopilot = { ...(brain.autopilot ?? { on: route.autopilot === "on" }), lastWeek: isoWeek(), lastRun: new Date().toISOString(), lastNote: r.note };
        await saveBrain(me, brain);
        const lead = route.autopilot === "on" ? "Autopilot is on: I'll draft your week every Monday. " : "";
        return { reply: lead + r.note + (r.made.length ? " Approve them all from Home, or open each one first." : ""), mood: r.made.length ? "happy" : "idle", actions: r.made.length ? [{ type: "navigate", href: "/home" }, { type: "refresh" }] : [{ type: "refresh" }], intent: "autopilot" };
      }
      case "tour":
        return { reply: "Let me show you around: five stops, about a minute.", mood: "happy", actions: [{ type: "tour" }], intent: "tour" };
      case "guide": {
        const g = GUIDES.find((x) => x.id === route.guide)!;
        // controls on a draft / video page: use the one open, else send them to the list first
        if (g.needs === "draft" && !ctx.draftId) return { reply: "Open the draft first (they're listed on the Create page), then ask me again and I'll show you.", mood: "talk", actions: [{ type: "navigate", href: "/create" }, { type: "highlight", target: "drafts", text: "Open the draft you want, then ask me again." }], intent: "guide" };
        if (g.needs === "video" && !ctx.projectId) return { reply: "Open the video first, then ask me again and I'll show you.", mood: "talk", actions: [{ type: "navigate", href: "/videos" }, { type: "highlight", target: "videos", text: "Open the video you want, then ask me again." }], intent: "guide" };
        const here = g.needs ? ctx.path : g.href;
        return { reply: g.tip, mood: "talk", actions: [...(here.split("#")[0] !== ctx.path ? [{ type: "navigate" as const, href: here }] : []), { type: "highlight", target: g.target, text: g.tip }], intent: "guide" };
      }
      case "settings": {
        const c = kitChange(msg)!;
        brain.kit = { ...brain.kit, ...c.kit };
        await saveBrain(me, brain);
        const text = `Done: ${c.said.join(", ")}. Your carousels, quote cards, captions and covers use it from now on.`;
        // point at the kit only when it's on screen; elsewhere the reply stays in the chat
        return { reply: ctx.path.startsWith("/brain") ? text : `${text} (My brand → Brand kit to fine-tune.)`, mood: "happy", actions: [{ type: "refresh" }, ...(ctx.path.startsWith("/brain") ? [{ type: "highlight" as const, target: "brand-kit", text }] : [])], intent: "settings" };
      }
      case "help":
        return { reply: HELP, mood: "talk", actions: [], intent: "help" };
      case "chat": {
        if (!aiEnabled()) return { reply: "I can answer open questions once AI writing is switched on. Right now I can still write, edit, schedule and make videos for you: try “write a post about …”.", mood: "thinking", actions: [], intent: "chat" };
        const answer = await paid(me.id, "chat", "pip", () => aiChatOnce(me.id, brain, msg));
        return { reply: answer, mood: "talk", actions: [], intent: "chat" };
      }
      case "navigate": {
        const href = PAGES[route.page ?? "home"] ?? "/home";
        return { reply: "Here you go.", mood: "happy", actions: [{ type: "navigate", href }], intent: "navigate" };
      }
      case "ideas": {
        const r = await generateIdeas(me, brain, route.topic ?? "");
        return { reply: `I added ${r.ideas.length} ideas${route.topic ? ` about ${route.topic}` : ""} to this week's board.${r.by === "template" ? " (Built from your Brain; connect AI for fresher ones.)" : ""}`, mood: "happy", actions: [{ type: "navigate", href: "/ideas" }, { type: "refresh" }], intent: "ideas" };
      }
      case "write": {
        const kind = route.kind ?? "linkedin";
        let topic = route.topic?.trim() || "";
        let base: { title: string; hook: string; angle: string; type: string; pillar: string } | null = null;
        if (!topic && ctx.draftId) {
          const d = await db.query.draft.findFirst({ where: and(eq(schema.draft.id, ctx.draftId), eq(schema.draft.userId, me.id)) });
          if (d) base = { title: d.title, hook: d.body.split("\n")[0], angle: d.body.slice(0, 600), type: d.ideaType || "lesson", pillar: d.pillar };
        }
        if (!base && !topic) topic = msg;
        const idea = base ?? { title: topic.slice(0, 120), hook: topic.slice(0, 200), angle: topic, type: "lesson", pillar: brain.pillars.find((p) => topic.toLowerCase().includes(p.toLowerCase())) ?? brain.pillars[0] ?? "" };
        let quoteText = idea.hook;
        if (kind === "quote") {
          // quote the user's own words on this topic when the Brain has them
          const words = new Set(topic.toLowerCase().match(/[a-z']{4,}/g) ?? []);
          const lines = [...brain.opinions, ...brain.wins, ...brain.samples.flatMap((s) => s.split(/(?<=[.!?])\s+|\n+/))]
            .map((l) => l.trim()).filter((l) => l.length >= 20 && l.length <= 160);
          const scored = lines.map((l) => ({ l, n: (l.toLowerCase().match(/[a-z']{4,}/g) ?? []).filter((w) => words.has(w)).length })).sort((a, b) => b.n - a.n);
          quoteText = scored[0]?.n ? scored[0].l : topic.charAt(0).toUpperCase() + topic.slice(1).replace(/[.!?]*$/, ".");
          idea.hook = quoteText;
        }
        const id = await createDraft(me, brain, plan, kind, idea, kind === "quote" ? { quote: { text: quoteText } } : {});
        const label = (KIND_LABEL[kind] ?? kind).replace(/^(LinkedIn|Instagram|X)\b|^\w/, (w) => (["LinkedIn", "Instagram", "X"].includes(w) ? w : w.toLowerCase()));
        return { reply: `Done: ${/^[aeiouAEIOUX]/.test(label) ? "an" : "a"} ${label} is ready for you to check.${aiEnabled() || kind === "quote" ? "" : " It's a template from your own words; fill in the [brackets]."}`, mood: "happy", actions: [{ type: "navigate", href: `/create/${id}` }], intent: "write" };
      }
      case "edit_draft": {
        if (!ctx.draftId) return { reply: "Open the draft you want me to change, then tell me what to do.", mood: "idle", actions: [], intent: "edit_draft" };
        const r = await editDraft(me, brain, ctx.draftId, route.instruction ?? msg);
        return { reply: r.note || "Updated.", mood: "happy", actions: [{ type: "refresh" }], intent: "edit_draft" };
      }
      case "approve": {
        if (!ctx.draftId) return { reply: "Open a draft first.", mood: "idle", actions: [], intent: "approve" };
        await db.update(schema.draft).set({ status: "approved", updatedAt: new Date() }).where(and(eq(schema.draft.id, ctx.draftId), eq(schema.draft.userId, me.id)));
        return { reply: "Approved. Say “schedule it for Tuesday 9am” or let me fill your week.", mood: "happy", actions: [{ type: "refresh" }], intent: "approve" };
      }
      case "schedule_draft": {
        if (!ctx.draftId && ctx.projectId) {
          const id = await createVideoPost(me, brain, ctx.projectId, ctx.clip ?? 1);
          return { reply: "I made it a post. Pick the accounts and a time on the right, then press Schedule.", mood: "happy", actions: [{ type: "navigate", href: `/create/${id}` }, { type: "highlight", target: "schedule-draft", text: "Pick a day and time, then Schedule." }], intent: "schedule_draft" };
        }
        if (!ctx.draftId) return { reply: "Open a draft first, or say “post 3 times a week” and I'll fill the queue.", mood: "idle", actions: [], intent: "schedule_draft" };
        const at = route.when ? new Date(route.when) : null;
        if (!at || isNaN(+at) || at < new Date()) return { reply: "When should it go out? For example “tomorrow 9am” or “Friday at 6pm”.", mood: "thinking", actions: [], intent: "schedule_draft" };
        await db.update(schema.draft).set({ scheduledAt: at, status: "scheduled", updatedAt: new Date() }).where(and(eq(schema.draft.id, ctx.draftId), eq(schema.draft.userId, me.id)));
        return { reply: `Scheduled for ${at.toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}.`, mood: "happy", actions: [{ type: "refresh" }], intent: "schedule_draft" };
      }
      case "post_now": {
        if (!ctx.draftId && ctx.projectId) {
          const id = await createVideoPost(me, brain, ctx.projectId, ctx.clip ?? 1);
          return { reply: `Here's clip ${ctx.clip ?? 1} as a post, with a caption from what you say in it. Pick the accounts, then post now or schedule it.`, mood: "happy", actions: [{ type: "navigate", href: `/create/${id}` }], intent: "post_now" };
        }
        if (!ctx.draftId) return { reply: "Open the draft you want to post.", mood: "idle", actions: [], intent: "post_now" };
        const st = await publishDraft(ctx.draftId);
        return { reply: st.status === "failed" ? `It didn't post: ${st.error}` : "Posted. I'll pull the results in over the next few hours.", mood: st.status === "failed" ? "thinking" : "happy", actions: [{ type: "refresh" }], intent: "post_now" };
      }
      case "autofill": {
        const placed = await autofill(me, brain, plan, route.perWeek ?? brain.cadence);
        return { reply: `I scheduled ${placed.length} approved draft${placed.length === 1 ? "" : "s"} across the next slots.`, mood: "happy", actions: [{ type: "navigate", href: "/calendar" }, { type: "refresh" }], intent: "autofill" };
      }
      case "video_new":
        if (ctx.path.startsWith("/studio")) return { reply: "Got it. I've set that as the edit brief below; check the plan, then record or upload.", mood: "happy", actions: [{ type: "brief", text: route.topic ?? msg }], intent: "video_new" };
      {
        const tpl = templateFor(route.topic ?? msg);
        return { reply: `Let's make it. I picked the ${tpl.name} edit and filled in your brief; change either in the Studio.`, mood: "happy", actions: [{ type: "navigate", href: `/studio?template=${tpl.id}&brief=${encodeURIComponent(route.topic ?? msg)}` }], intent: "video_new" };
      }
      case "video_edit": {
        if (!ctx.projectId) return { reply: "Open the video you want me to change.", mood: "idle", actions: [], intent: "video_edit" };
        const r = await editVideo(me, brain, ctx.projectId, ctx.clip ?? 1, route.instruction ?? msg);
        return { reply: r.reply ?? "On it. The new cut will appear here in about a minute, in every format.", mood: "thinking", actions: [{ type: "refresh" }], intent: "video_edit" };
      }
      case "brain_add": {
        const field = (route.brainField ?? "opinions") as "pillars" | "opinions" | "wins" | "wordsUse" | "wordsAvoid" | "story" | "audience";
        const text = (route.topic ?? msg).trim();
        if (field === "story" || field === "audience") brain[field] = field === "story" && brain.story ? `${brain.story}\n${text}` : text;
        else {
          const label0 = { pillars: "topics", opinions: "opinions", wins: "wins and lessons", wordsUse: "words you use", wordsAvoid: "words you avoid" }[field];
          if (brain[field].some((x) => x.trim().toLowerCase() === text.toLowerCase())) return { reply: `That's already in your ${label0}.`, mood: "happy", actions: [], intent: "brain_add" };
          if (field === "pillars" && brain.pillars.length >= 5) return { reply: "You already have 5 topics. Remove one in your brand profile first.", mood: "thinking", actions: [], intent: "brain_add" };
          brain[field] = [...brain[field], text];
        }
        await saveBrain(me, brain);
        const label = { pillars: "topics", opinions: "opinions", wins: "wins and lessons", wordsUse: "words you use", wordsAvoid: "words you avoid", story: "story", audience: "audience" }[field];
        return { reply: `Remembered. I added that to your ${label}; it shapes your next ideas and drafts.`, mood: "happy", actions: [{ type: "refresh" }], intent: "brain_add" };
      }
    }
  } catch (e) {
    const m = e instanceof ActionError || e instanceof LimitError || e instanceof PublishError || e instanceof Error ? e.message : "Something went wrong.";
    return { reply: m, mood: "thinking", actions: [], intent: route.intent };
  }
  return { reply: HELP, mood: "talk", actions: [], intent: "help" };
}
