import { aiEnabled } from "@/lib/ai";
import { BrainData, analyzeVoice, brainScore, DEFAULT_KIT } from "@/lib/brain";
import { apiUser, loadBrain, saveBrain, unauthorized } from "@/lib/server";

export async function GET() {
  const me = await apiUser();
  if (!me) return unauthorized();
  const { brain, plan } = await loadBrain(me);
  return Response.json({ brain, plan, ai: aiEnabled(), score: brainScore(brain) });
}

const str = (v: unknown, n = 2000) => String(v ?? "").trim().slice(0, n);
const list = (v: unknown, n = 30, len = 600) =>
  Array.isArray(v) ? v.map((x) => str(x, len)).filter(Boolean).slice(0, n) : undefined;
const HEX = /^#[0-9a-f]{6}$/i;

/** Merge a partial update into the Brain. Unknown keys are ignored. */
export async function PUT(req: Request) {
  const me = await apiUser();
  if (!me) return unauthorized();
  const body = (await req.json().catch(() => ({}))) as Partial<BrainData> & Record<string, unknown>;
  const { brain } = await loadBrain(me);
  const next: BrainData = { ...brain };
  for (const k of ["role", "company", "audience", "goals"] as const) if (k in body) next[k] = str(body[k], 400);
  if ("story" in body) next.story = str(body.story, 4000);
  for (const k of ["pillars", "opinions", "wins", "wordsUse", "wordsAvoid"] as const) {
    const l = list(body[k], k === "pillars" ? 6 : 30, 600);
    if (l) next[k] = l;
  }
  for (const k of ["likedPosts", "samples"] as const) {
    const l = list(body[k], 30, 12000);
    if (l) next[k] = l;
  }
  if (typeof body.step === "number") next.step = Math.max(next.step, Math.min(20, body.step | 0));
  if (typeof body.onboarded === "boolean") next.onboarded = body.onboarded;
  if (typeof body.cadence === "number") next.cadence = Math.max(1, Math.min(14, body.cadence | 0));
  if (body.kit && typeof body.kit === "object") {
    const k = body.kit as Record<string, unknown>;
    const kit = { ...next.kit };
    for (const f of ["name", "title", "handle", "cta"] as const) if (f in k) kit[f] = str(k[f], 80);
    for (const f of ["accent", "background"] as const) if (typeof k[f] === "string" && HEX.test(k[f] as string)) kit[f] = k[f] as string;
    if (["condensed", "serif", "sans"].includes(k.font as string)) kit.font = k.font as typeof kit.font;
    if (["karaoke", "bold_pop", "hormozi", "boxed", "minimal"].includes(k.captionStyle as string)) kit.captionStyle = k.captionStyle as typeof kit.captionStyle;
    for (const f of ["intro", "outro", "lowerThird"] as const) if (typeof k[f] === "boolean") kit[f] = k[f] as boolean;
    if (k.reset === true) Object.assign(kit, { ...DEFAULT_KIT, name: kit.name, title: kit.title, handle: kit.handle, headshot: kit.headshot, logo: kit.logo });
    next.kit = kit;
  }
  if (body.consentAvatar === true) {
    next.consent = { ...next.consent, avatar: { at: new Date().toISOString(), text: "I confirm the face and voice used for my avatar are my own, I consent to creating an AI avatar of myself, and I understand every avatar video will be labelled as AI-generated." } };
  }
  // local voice analysis runs whenever their own posts change (AI adds more on request)
  if ("samples" in body) {
    const local = analyzeVoice(next.samples);
    next.voice = { ...next.voice, stats: local.stats, summary: next.voice.by && next.voice.by !== "local analysis" ? next.voice.summary : local.summary,
      by: next.voice.by && next.voice.by !== "local analysis" ? next.voice.by : local.by, updatedAt: local.updatedAt };
  }
  await saveBrain(me, next);
  return Response.json({ brain: next, score: brainScore(next) });
}
