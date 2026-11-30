import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod/v4";
import { BrainData, IDEA_TYPES, PLATFORM_RULES, lintDraft } from "@/lib/brain";
import { recordUsage } from "@/lib/server";

// All AI writing goes through here. Without ANTHROPIC_API_KEY every AI feature shows
// "Connect AI to enable" and the rule-based templates in lib/templates.ts keep the app usable.
export const WRITER = "claude-sonnet-5-5"; // anything the user reads
export const WORKER = "claude-haiku-5-5";  // high-volume structured jobs and checks
const PRICE: Record<string, { in: number; out: number; cacheRead: number }> = {
  [WRITER]: { in: 2, out: 10, cacheRead: 0.1 },
  [WORKER]: { in: 0.1, out: 0.5, cacheRead: 0.01 },
};

export const aiEnabled = () => !!process.env.ANTHROPIC_API_KEY;
export class AiOff extends Error {
  constructor() { super("Connect AI to enable this: add ANTHROPIC_API_KEY to .env.local and restart."); }
}

let client: Anthropic | null = null;
const getClient = () => (client ??= new Anthropic());

const RULES = `You are the ghostwriter inside Presence, a personal-brand studio for busy founders and professionals.
You write as the user, in their voice, from what is in their Brand Brain. Rules you never break:
- Never invent facts, numbers, results, clients, quotes or stories. Use only what the Brain says. If a piece needs a detail the Brain does not have, write [bracketed placeholder] for the user to fill in.
- Sound like the user, not like AI. Match their sentence length, formatting habits, emoji and hashtag use.
- Never use these: "in today's fast-paced world", "game-changer", "delve", "unlock", "unleash", "elevate", "navigate the complexities", "ever-evolving landscape", "it's not just about X, it's about Y", "let that sink in", "harness", "testament", "tapestry", "embark", "deep dive", "buckle up", "here's the kicker", "thrilled to announce", "moreover", "furthermore". At most one em dash per piece.
- No hype, no engagement bait, no "Agree?" endings. Plain words. Specific beats general.`;

export function brainText(b: BrainData) {
  const list = (xs: string[]) => (xs.length ? xs.map((x) => `- ${x}`).join("\n") : "(none yet)");
  const v = b.voice;
  return `# Brand Brain
Name: ${b.kit.name || "(not given)"}  Title: ${b.kit.title || b.role || "(not given)"}  Handle: ${b.kit.handle || "(none)"}
Role: ${b.role || "(not given)"}  Company: ${b.company || "(not given)"}
Audience: ${b.audience || "(not given)"}
Goal: ${b.goals || "(not given)"}
## Pillars (topics they want to be known for)
${list(b.pillars)}
## Opinions and hot takes
${list(b.opinions)}
## Career story
${b.story || "(not given)"}
## Wins and lessons
${list(b.wins)}
## Words they use
${b.wordsUse.join(", ") || "(none given)"}
## Words they never use
${b.wordsAvoid.join(", ") || "(none given)"}
## Voice profile
${[...(v.summary ?? []), v.tone ? `Tone: ${v.tone}` : "", ...(v.doList ?? []).map((x) => `Do: ${x}`), ...(v.dontList ?? []).map((x) => `Don't: ${x}`)].filter(Boolean).join("\n") || "(not analysed yet)"}
## Their own past posts (match this voice)
${b.samples.slice(0, 5).map((s, i) => `<post ${i + 1}>\n${s.slice(0, 2500)}\n</post>`).join("\n") || "(none yet)"}
## Posts by others they like (style reference only, never copy)
${b.likedPosts.slice(0, 3).map((s, i) => `<liked ${i + 1}>\n${s.slice(0, 1500)}\n</liked>`).join("\n") || "(none)"}`;
}

async function ask<T extends z.ZodType>(opts: {
  userId: string; brain: BrainData; model: string; task: string; schema: T; detail: string; maxTokens?: number;
}): Promise<z.infer<T>> {
  if (!aiEnabled()) throw new AiOff();
  const writer = opts.model === WRITER;
  const res = await getClient().beta.messages.parse({
    model: opts.model,
    max_tokens: opts.maxTokens ?? 8000,
    // the Brain is sent with every request: cache it (stable rules first, then the Brain)
    system: [
      { type: "text", text: RULES },
      { type: "text", text: brainText(opts.brain), cache_control: { type: "ephemeral" } },
    ],
    messages: [{ role: "user", content: opts.task }],
    output_config: { format: betaZodOutputFormat(opts.schema), ...(writer ? {} : { effort: "low" as const }) },
    // on a policy decline, the API re-runs the request on a fallback model inside the same call
    ...(writer ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
  });
  const u = res.usage;
  const p = PRICE[opts.model] ?? PRICE[WRITER];
  const cost = ((u.input_tokens + (u.cache_creation_input_tokens ?? 0) * 1.25) * p.in + (u.cache_read_input_tokens ?? 0) * p.cacheRead + u.output_tokens * p.out) / 1e6;
  await recordUsage(opts.userId, "ai", opts.detail, {
    model: opts.model, tokensIn: u.input_tokens + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0),
    tokensOut: u.output_tokens, costUsd: cost,
  });
  if (res.stop_reason === "refusal") throw new Error("The AI declined this request. Try rewording the idea.");
  if (res.stop_reason === "max_tokens") throw new Error("The AI ran out of room. Try a shorter request.");
  if (!res.parsed_output) throw new Error("The AI's answer could not be read. Please try again.");
  return res.parsed_output as z.infer<T>;
}

// ------------------------------------------------------------- ideas
const IdeaSchema = z.object({
  ideas: z.array(z.object({
    title: z.string().describe("short working title"),
    hook: z.string().describe("one-line hook in their voice"),
    angle: z.string().describe("1-2 sentences: what the piece says, grounded in the Brain"),
    pillar: z.string().describe("one of their pillars, exactly as written"),
    type: z.enum(Object.keys(IDEA_TYPES) as [string, ...string[]]),
    format: z.enum(["linkedin", "x", "thread", "instagram", "carousel", "video", "quote"]),
  })),
});
export type AiIdea = z.infer<typeof IdeaSchema>["ideas"][number];

export async function aiIdeas(userId: string, brain: BrainData, count: number, extra: string) {
  const r = await ask({
    userId, brain, model: WRITER, schema: IdeaSchema, detail: "ideas",
    task: `Propose ${count} content ideas for this week. Spread them across their pillars and across idea types (${Object.values(IDEA_TYPES).join(", ")}). Suggest the format that fits each idea best (mix text posts, carousels, a video or two, a quote card). Every idea must come from something in the Brain (an opinion, a story, a win, a lesson, a pillar); never invent experiences.\n${extra}`,
  });
  return r.ideas;
}

const MineSchema = IdeaSchema;
export async function aiMine(userId: string, brain: BrainData, transcript: string) {
  const r = await ask({
    userId, brain, model: WRITER, schema: MineSchema, detail: "mine",
    task: `Here is a transcript of the user talking (podcast, talk or video). Mine it for 5-10 separate content ideas: each a distinct point, story or opinion they actually said. Quote their real phrasing in hooks where possible.\n<transcript>\n${transcript}\n</transcript>`,
  });
  return r.ideas;
}

// ------------------------------------------------------------- text posts and scripts
const PostSchema = z.object({
  hooks: z.array(z.string()).describe("exactly 3 different opening lines"),
  body: z.string().describe("the full piece, starting with the first hook"),
  claims: z.array(z.string()).describe("any statement of fact or number the user should confirm before posting; empty if none"),
});

export async function aiWrite(userId: string, brain: BrainData, kind: string, idea: { title: string; hook: string; angle: string; type: string; pillar: string }) {
  const rules = PLATFORM_RULES[kind] ?? PLATFORM_RULES.linkedin;
  const r = await ask({
    userId, brain, model: WRITER, schema: PostSchema, detail: `write:${kind}`,
    task: `Write a ${rules.label} piece from this idea.\nIdea: ${idea.title}\nType: ${IDEA_TYPES[idea.type] ?? idea.type}\nPillar: ${idea.pillar}\nSuggested hook: ${idea.hook}\nAngle: ${idea.angle}\n\nFormat rules: ${rules.rules}\nGive 3 hook options (different approaches: e.g. a bold claim, a question, a story opener). The body starts with the first hook.`,
  });
  const check = await aiSelfCheck(userId, brain, r.body);
  return { ...r, check };
}

const CheckSchema = z.object({
  soundsLikeThem: z.string().describe("one honest sentence: does this sound like the user's past posts, and what doesn't"),
  issues: z.array(z.string()).describe("banned phrases, clichés, invented facts or numbers not in the Brain; empty if none"),
});
export async function aiSelfCheck(userId: string, brain: BrainData, text: string) {
  try {
    return await ask({
      userId, brain, model: WORKER, schema: CheckSchema, detail: "self-check", maxTokens: 2000,
      task: `Check this draft before the user sees it. Does it sound like them? Any banned phrases or AI clichés? Any facts, numbers, names or stories that are NOT in the Brain (invented)?\n<draft>\n${text}\n</draft>`,
    });
  } catch {
    return { soundsLikeThem: "", issues: [] };
  }
}

const RewriteSchema = z.object({ body: z.string(), note: z.string().describe("one short line on what you changed") });
export async function aiRewrite(userId: string, brain: BrainData, kind: string, body: string, instruction: string) {
  const rules = PLATFORM_RULES[kind] ?? PLATFORM_RULES.linkedin;
  return ask({
    userId, brain, model: WRITER, schema: RewriteSchema, detail: `rewrite:${kind}`,
    task: `Edit this ${rules.label} draft. The user's instruction: "${instruction}". Change only what the instruction asks; keep everything else. Format rules: ${rules.rules}. If they ask for a story or detail the Brain doesn't have, add a [bracketed placeholder] instead of inventing one.\n<draft>\n${body}\n</draft>`,
  });
}

// ------------------------------------------------------------- carousels
const CarouselSchema = z.object({
  slides: z.array(z.object({
    layout: z.enum(["cover", "tip", "beforeafter", "framework", "quote", "stat", "cta"]),
    kicker: z.string().describe("tiny label above the title, e.g. '01' or 'MYTH'; may be empty"),
    title: z.string().describe("max 8 words"),
    body: z.string().describe("max 30 words; for beforeafter use 'Before: ... || After: ...'; for framework use 3-4 steps separated by ' || '"),
  })),
  caption: z.string().describe("the post caption that goes with the carousel"),
});
export async function aiCarousel(userId: string, brain: BrainData, idea: { title: string; hook: string; angle: string; type: string; pillar: string }) {
  return ask({
    userId, brain, model: WRITER, schema: CarouselSchema, detail: "carousel",
    task: `Turn this idea into a 7-9 slide carousel.\nIdea: ${idea.title}\nHook: ${idea.hook}\nAngle: ${idea.angle}\nSlide 1 is layout "cover" with the hook. Middle slides deliver the value (tip, beforeafter, framework, quote). Use layout "stat" ONLY for a number that is in the Brain. The last slide is layout "cta" with their call to action. Few words per slide.`,
  });
}

// ------------------------------------------------------------- voice profile
const VoiceSchema = z.object({
  summary: z.array(z.string()).describe("4-7 plain-language lines to show the user, e.g. 'You write short punchy lines, avoid jargon, often start with a question.'"),
  tone: z.string(),
  doList: z.array(z.string()).describe("3-6 habits to copy"),
  dontList: z.array(z.string()).describe("3-6 things they never do"),
});
export async function aiVoice(userId: string, brain: BrainData) {
  return ask({
    userId, brain, model: WRITER, schema: VoiceSchema, detail: "voice",
    task: "Study the user's own past posts and transcripts in the Brain and describe their writing voice: sentence length, tone, vocabulary, emoji use, formatting habits, how they open and close. Be specific to them; quote their real habits.",
  });
}

// ------------------------------------------------------------- quotes
const QuoteSchema = z.object({ lines: z.array(z.string()).describe("up to 5 lines, copied word for word from the text") });
export async function aiQuotes(userId: string, brain: BrainData, text: string) {
  return ask({
    userId, brain, model: WORKER, schema: QuoteSchema, detail: "quotes", maxTokens: 2000,
    task: `Pick the most quotable lines from this text, word for word (no rewriting), each under 25 words and strong on its own.\n<text>\n${text.slice(0, 20000)}\n</text>`,
  });
}

export { lintDraft };

// ------------------------------------------------------------- video: brief -> edit plan, chat -> engine commands
const VideoPlanSchema = z.object({
  captionStyle: z.enum(["karaoke", "bold_pop", "hormozi", "boxed", "minimal"]),
  music: z.enum(["chill", "upbeat", "cinematic", "hype", "none"]),
  pace: z.enum(["tight", "normal", "relaxed"]),
  targetSeconds: z.number().nullable().describe("length to keep in seconds, null to keep the whole take"),
  hook: z.string().nullable().describe("hook title text if the user asked for one, empty string for none, null to auto-pick"),
  emojis: z.boolean(), pictures: z.boolean(), sfx: z.boolean(), broll: z.boolean(),
  lowerThird: z.boolean(), intro: z.boolean(), outro: z.boolean(),
  look: z.enum(["none", "clean", "warm", "film", "moody", "punchy", "mono"]).describe("colour look"),
  zoom: z.boolean().describe("punch-in zooms on key lines"),
  studioSound: z.boolean().describe("clean up voice audio"),
  warmth: z.number().describe("-0.1 cooler .. 0.1 warmer, 0 neutral"),
});
export async function aiVideoPlan(userId: string, brain: BrainData, brief: string, current: object) {
  return ask({
    userId, brain, model: WORKER, schema: VideoPlanSchema, detail: "video-plan", maxTokens: 1500,
    task: `A user describes how they want their talking-head video edited. Turn it into editor settings. Start from the current settings and change only what the brief asks for or clearly implies (e.g. "for LinkedIn, professional" means boxed captions, no emojis; "energetic reel" means tight cuts, punchy captions, hype music).\nCurrent settings: ${JSON.stringify(current)}\nBrief: """${brief}"""`,
  });
}

const VideoEditSchema = z.object({
  commands: z.array(z.string()).describe("short commands from the allowed list, in order"),
  reply: z.string().describe("one friendly sentence saying what will change, or what isn't possible"),
});
export async function aiVideoEdit(userId: string, brain: BrainData, message: string) {
  return ask({
    userId, brain, model: WORKER, schema: VideoEditSchema, detail: "video-edit", maxTokens: 800,
    task: `Translate the user's request about their edited video into commands the editor understands. Allowed commands (use these exact phrasings, numbers may change): "faster", "slower", "bigger captions", "smaller captions", "karaoke captions", "bold captions", "punch captions", "boxed captions", "minimal captions", "no music", "chill music", "upbeat music", "cinematic music", "hype music", "no emojis", "add emojis", "no pictures", "no progress bar", "cut the first 3 seconds", "cut the last 3 seconds", "change the hook to <text>", "remove the hook", "no sound effects", "add sound effects", "no b-roll", "add b-roll", "warmer", "cooler", "brighter", "darker", "more colour", "remove ums and retakes", "hide the lower third", "show the lower third", "add an intro card", "remove the intro", "add the outro", "remove the outro". If something can't be done with these, leave it out and say so in the reply.\nRequest: """${message}"""`,
  });
}

// ------------------------------------------------------------- carousel edits in plain words
export async function aiCarouselEdit(userId: string, brain: BrainData, slides: unknown, instruction: string) {
  return ask({
    userId, brain, model: WRITER, schema: CarouselSchema, detail: "carousel-edit",
    task: `Edit this carousel. The user's instruction: "${instruction}". Change only what they asked (a slide number refers to its position, starting at 1). Keep the other slides exactly as they are. Never invent numbers.\n<slides>${JSON.stringify(slides)}</slides>`,
  });
}

// ------------------------------------------------------------- Pip: understand a request anywhere in the app
export const PIP_INTENTS = ["chat", "ideas", "write", "edit_draft", "approve", "schedule_draft", "post_now", "autofill", "video_new", "video_edit", "brain_add", "navigate", "help"] as const;
const RouteSchema = z.object({
  intent: z.enum(PIP_INTENTS),
  kind: z.enum(["linkedin", "x", "thread", "instagram", "carousel", "quote", "script"]).nullable().describe("format for write"),
  topic: z.string().nullable().describe("what to write about / ideas focus / video brief / brain text"),
  instruction: z.string().nullable().describe("for edit_draft or video_edit: the change, in the user's words"),
  when: z.string().nullable().describe("for schedule_draft: ISO 8601 local date-time"),
  perWeek: z.number().nullable(),
  brainField: z.enum(["pillars", "opinions", "wins", "story", "wordsUse", "wordsAvoid", "audience"]).nullable(),
  page: z.enum(["home", "ideas", "create", "studio", "videos", "calendar", "analytics", "brain", "settings"]).nullable(),
});
export async function aiRoute(userId: string, brain: BrainData, message: string, context: string) {
  return ask({
    userId, brain, model: WORKER, schema: RouteSchema, detail: "pip-route", maxTokens: 800,
    task: `You are Pip, the user's brand assistant inside Presence. Pick the one action that does what they asked.\nWhere they are: ${context}\nNow: ${new Date().toString()}\nActions: chat (answer a question, give advice, brainstorm, explain, or anything that is not one of the other actions) · ideas (new idea board, optional focus) · write (new draft of a kind about a topic) · edit_draft (change the draft they're looking at) · approve (approve that draft) · schedule_draft (schedule that draft at a time) · post_now (publish that draft now) · autofill (schedule approved drafts N per week) · video_new (start a new video with a brief) · video_edit (change the video they're looking at) · brain_add (remember a fact about them) · navigate (open a page) · help.\nRequest: """${message}"""`,
  });
}

// ------------------------------------------------------------- Pip chat: any question, streamed
const CHAT_RULES = `You are Pip, the assistant inside Presence, a personal-brand studio. You talk with the user like a sharp, kind
brand strategist and editor who knows their Brand Brain (below). Answer any question: content strategy, hooks, what to post,
how to grow on LinkedIn/Instagram/X/YouTube, video and editing advice, positioning, pricing, career and founder questions, or
anything else. Be direct and specific to them; short paragraphs and lists; no filler, no hype. Never invent facts about the user,
their numbers or results. If they ask you to create, edit, schedule or post something, say you've noted it and suggest the exact
words to type, e.g. "write a carousel about X" (the app does those actions itself).`;

export type ChatTurn = { role: "user" | "assistant"; content: string };
export type ChatFile = { name: string; kind: "doc" | "image"; mime: string; text: string; data?: string };

/** The user's turn: attached documents and images first, then the question. */
function userTurn(message: string, files: ChatFile[]) {
  if (!files.length) return message;
  return [
    ...files.map((f) => f.kind === "image" && f.data
      ? { type: "image" as const, source: { type: "base64" as const, media_type: f.mime as "image/png" | "image/jpeg" | "image/webp" | "image/gif", data: f.data } }
      : { type: "document" as const, title: f.name, source: { type: "text" as const, media_type: "text/plain" as const, data: f.text.slice(0, 120000) || "(empty)" } }),
    { type: "text" as const, text: message },
  ];
}

/** Streams Pip's answer as plain text; records tokens and cost when the stream ends. */
export function aiChatStream(userId: string, brain: BrainData, history: ChatTurn[], message: string, files: ChatFile[] = []) {
  if (!aiEnabled()) throw new AiOff();
  const enc = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        const stream = getClient().messages.stream({
          model: WRITER,
          max_tokens: 8000,
          system: [
            { type: "text", text: CHAT_RULES },
            { type: "text", text: brainText(brain), cache_control: { type: "ephemeral" } },
          ],
          output_config: { effort: "medium" },
          messages: [...history.slice(-20).map((m) => ({ role: m.role, content: m.content })), { role: "user" as const, content: userTurn(message, files) }],
        });
        stream.on("text", (t) => controller.enqueue(enc.encode(t)));
        const final = await stream.finalMessage();
        if (final.stop_reason === "refusal") controller.enqueue(enc.encode("\n\n(I can't help with that one.)"));
        const u = final.usage;
        const p = PRICE[WRITER];
        await recordUsage(userId, "ai", "chat", {
          model: WRITER, tokensIn: u.input_tokens + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0), tokensOut: u.output_tokens,
          costUsd: ((u.input_tokens + (u.cache_creation_input_tokens ?? 0) * 1.25) * p.in + (u.cache_read_input_tokens ?? 0) * p.cacheRead + u.output_tokens * p.out) / 1e6,
        });
      } catch (e) {
        controller.enqueue(enc.encode(`\n\n(Something went wrong: ${e instanceof Error ? e.message : "unknown error"})`));
      }
      controller.close();
    },
  });
}

/** Non-streamed short answer, for the small prompt boxes. */
export async function aiChatOnce(userId: string, brain: BrainData, message: string, files: ChatFile[] = []) {
  const reader = aiChatStream(userId, brain, [], `${message}\n\n(Answer in under 120 words.)`, files).getReader();
  const dec = new TextDecoder();
  let out = "";
  for (;;) { const { done, value } = await reader.read(); if (done) break; out += dec.decode(value); }
  return out.trim();
}
