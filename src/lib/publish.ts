import fs from "node:fs";
import path from "node:path";
import { and, desc, eq, lte, ne } from "drizzle-orm";
import { db, schema } from "@/db";
import type { DraftData, PublishState } from "@/db/schema";
import { ASPECT_DIR } from "@/lib/jobs";
import { defaultTargets, SUITS } from "@/lib/platforms";
export { defaultTargets, SUITS };
import { draftFileBase, draftPdf, draftPngs } from "@/lib/exporter";
import { normalizeBrain, type BrainData } from "@/lib/brain";
import { LimitError, normalizePlan, PLANS, projectDir, refundCredits, spendCredits, type PlanId } from "@/lib/server";
import { viaWorker, workerClip } from "@/lib/worker";
import {
  accountIdOf, createPost, getPost, PLATFORMS, postAnalytics, uploadMedia, zernioEnabled, ZernioError,
  type MediaItem, type PlatformTarget, type ZPost,
} from "@/lib/zernio";

type Draft = typeof schema.draft.$inferSelect;
type Account = typeof schema.socialAccount.$inferSelect;


export const canAutoPost = (plan: PlanId) => PLANS[plan].accounts > 0;


export class PublishError extends Error {}

const VIDEO_ASPECT: Record<string, string[]> = {
  instagram: ["9:16", "4:5", "1:1"], tiktok: ["9:16"], youtube: ["9:16", "16:9"], linkedin: ["4:5", "1:1", "9:16"],
  twitter: ["16:9", "4:5", "1:1"], threads: ["4:5", "9:16"], facebook: ["4:5", "9:16"],
};

/** A caption too long for one of the chosen accounts, in plain words. */
function a_maxText(accounts: Account[], text: string) {
  const over = accounts.map((a) => PLATFORMS[a.platform]).find((p) => p && text.length > p.maxText);
  return over ? `Caption too long for ${over.label}: ${text.length} of ${over.maxText} characters.` : null;
}

/** Checks a draft can go to these accounts, before anything is uploaded. Returns problems in plain words. */
export async function checkDraft(d: Draft, accounts: Account[]): Promise<string[]> {
  const problems: string[] = [];
  if (!accounts.length) problems.push("Pick at least one account to post to.");
  for (const a of accounts) {
    const p = PLATFORMS[a.platform];
    const label = p?.label ?? a.platform;
    if (!a.active) problems.push(`${label} (${a.username}) is disconnected. Reconnect it on the Post page.`);
    const hasMedia = ["carousel", "quote", "script", "video"].includes(d.kind);
    if (p?.needsMedia && !hasMedia) problems.push(`${label} needs an image or video. Make a quote card, carousel or video from this idea and post that.`);
    if (["linkedin", "x", "instagram"].includes(d.kind) && p && d.body.length > p.maxText) problems.push(`Too long for ${label}: ${d.body.length} of ${p.maxText} characters.`);
    if (d.kind === "thread" && a.platform !== "twitter") problems.push("Threads only post to X.");
    if (d.kind === "carousel" && !["linkedin", "instagram", "facebook", "threads", "twitter"].includes(a.platform)) problems.push(`Carousels can't go to ${label}.`);
  }
  if (d.kind === "thread" && d.body.split(/\n-{3,}\n/).some((p) => p.length > 280)) problems.push("A post in this thread is over 280 characters.");
  if (d.kind === "video" && a_maxText(accounts, d.body)) problems.push(a_maxText(accounts, d.body)!);
  if (d.kind === "script" || d.kind === "video") {
    const p = d.data.projectId ? await db.query.project.findFirst({ where: eq(schema.project.id, d.data.projectId) }) : await latestVideoFor(d);
    if (!p || p.status !== "done") problems.push("Record or upload the video for this script first, and wait until it's edited.");
  }
  const text = d.kind === "carousel" ? [...(d.data.slides ?? []).flatMap((x) => [x.title, x.body, x.kicker ?? ""]), d.body].join(" ") : d.body;
  if (/\[[^\]]{2,}\]/.test(text)) problems.push("Fill in the [brackets] before posting.");
  return [...new Set(problems)];
}

async function latestVideoFor(d: Draft) {
  const rows = await db.select().from(schema.project).where(and(eq(schema.project.userId, d.userId), eq(schema.project.draftId, d.id))).orderBy(desc(schema.project.createdAt)).limit(1);
  return rows[0];
}

/** Builds the post body: uploads media (rendered slides, PDF, video in the right shape for each platform). */
async function buildPost(d: Draft, brain: BrainData, accounts: Account[]) {
  const platforms: PlatformTarget[] = [];
  let content = d.body;
  let mediaItems: MediaItem[] | undefined;
  // storage-safe file names: no spaces or odd characters
  const base = draftFileBase(d).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || d.kind;
  const cache = new Map<string, MediaItem[]>();
  const once = async (key: string, make: () => Promise<MediaItem[]>) => {
    if (!cache.has(key)) cache.set(key, await make());
    return cache.get(key)!;
  };
  const pngs = async () => once("png", async () => {
    const files = await draftPngs(d.userId, brain, d);
    const out: MediaItem[] = [];
    for (const [i, buf] of files.slice(0, 20).entries()) out.push({ type: "image", url: await uploadMedia({ name: `${base}-${i + 1}.png`, contentType: "image/png", data: buf }) });
    return out;
  });

  if (d.kind === "carousel" || d.kind === "quote") {
    for (const a of accounts) {
      const media = d.kind === "carousel" && a.platform === "linkedin"
        ? await once("pdf", async () => [{ type: "document" as const, url: await uploadMedia({ name: `${base}.pdf`, contentType: "application/pdf", data: await draftPdf(d.userId, brain, d) }) }])
        : await pngs();
      platforms.push({ platform: a.platform, accountId: a.id, customMedia: media });
    }
    mediaItems = platforms[0]?.customMedia;
    if (d.kind === "quote") content = d.data.quote?.text && d.body === d.data.quote.text ? `${d.body}\n\n${brain.kit.cta}` : d.body;
  } else if (d.kind === "script" || d.kind === "video") {
    const p = d.data.projectId ? await db.query.project.findFirst({ where: eq(schema.project.id, d.data.projectId) }) : await latestVideoFor(d);
    if (!p || p.status !== "done") throw new PublishError("The video for this script isn't ready yet.");
    const available = [p.aspect, ...Object.entries(p.formats).filter(([, s]) => s === "done").map(([a]) => a)];
    for (const a of accounts) {
      const aspect = (VIDEO_ASPECT[a.platform] ?? ["4:5"]).find((x) => available.includes(x)) ?? p.aspect;
      const clipFile = `clip_${String(d.kind === "video" ? d.data.clip ?? 1 : 1).padStart(2, "0")}.mp4`;
      const media = await once(aspect, async () => {
        const name = `${base}-${ASPECT_DIR(aspect)}.mp4`;
        // on the hosted site the finished video lives on the video worker
        if (viaWorker()) {
          const data = await workerClip(p.id, aspect, clipFile);
          if (!data) throw new PublishError("The edited video file is missing. Re-run the edit.");
          return [{ type: "video" as const, url: await uploadMedia({ name, contentType: "video/mp4", data }) }];
        }
        const file = path.join(projectDir(p.id), "out", aspect === p.aspect ? "" : ASPECT_DIR(aspect), clipFile);
        if (!fs.existsSync(file)) throw new PublishError("The edited video file is missing. Re-run the edit.");
        return [{ type: "video" as const, url: await uploadMedia({ name, contentType: "video/mp4", path: file }) }];
      });
      platforms.push({
        platform: a.platform, accountId: a.id, customMedia: media,
        ...(a.platform === "youtube" ? { platformSpecificData: { title: (d.title || "New video").slice(0, 100), visibility: "public", madeForKids: false } } : {}),
      });
    }
    mediaItems = platforms[0]?.customMedia;
    // a video post's caption is the draft itself; a script posts its hook and the call to action
    const hook = d.body.split("\n").find((l) => l.trim() && !/^\[.*\]$/.test(l.trim())) ?? d.title;
    content = d.kind === "video" ? d.body.trim() : `${hook}\n\n${brain.kit.cta}`.trim();
  } else if (d.kind === "thread") {
    const items = d.body.split(/\n-{3,}\n/).map((t) => t.trim()).filter(Boolean).map((t) => ({ content: t }));
    for (const a of accounts) platforms.push({ platform: a.platform, accountId: a.id, platformSpecificData: { threadItems: items } });
    content = items[0]?.content ?? "";
  } else {
    for (const a of accounts) platforms.push({ platform: a.platform, accountId: a.id });
  }
  return { content, mediaItems, platforms, ...(d.kind === "script" || d.kind === "video" ? { title: d.title } : {}), metadata: { presenceDraftId: d.id } };
}

function stateFrom(post: ZPost, prev?: PublishState): PublishState {
  const status = post.status === "published" ? "published" : post.status === "partial" ? "partial"
    : post.status === "failed" ? "failed" : post.status === "cancelled" ? "failed" : "publishing";
  const results = (post.platforms ?? []).map((p) => ({
    accountId: accountIdOf(p.accountId), platform: p.platform, status: p.status ?? post.status, url: p.platformPostUrl, error: p.errorMessage,
  }));
  const err = results.filter((r) => r.error).map((r) => `${PLATFORMS[r.platform]?.label ?? r.platform}: ${r.error}`).join(" · ");
  return { ...prev, provider: "zernio", postId: post._id, status, results: results.length ? results : prev?.results, error: err || undefined };
}

async function save(d: Draft, data: DraftData, extra: Partial<typeof schema.draft.$inferInsert> = {}) {
  await db.update(schema.draft).set({ data, updatedAt: new Date(), ...extra }).where(eq(schema.draft.id, d.id));
}

/** Publishes a draft now to its target accounts. Safe to retry: one idempotency key per attempt. */
export async function publishDraft(draftId: string): Promise<PublishState> {
  if (!zernioEnabled()) throw new PublishError("Posting from Presence isn't switched on for this site yet. Copy the post and paste it into the app.");
  const d = await db.query.draft.findFirst({ where: eq(schema.draft.id, draftId) });
  if (!d) throw new PublishError("Draft not found.");
  if (d.data.publish?.status === "publishing") return d.data.publish;
  const row = await db.query.brain.findFirst({ where: eq(schema.brain.userId, d.userId) });
  const plan = normalizePlan(row?.plan);
  if (!canAutoPost(plan)) throw new PublishError(`Posting from Presence is on the Pro and Studio plans. On ${PLANS[plan].name}, copy and post by hand.`);
  const brain = normalizeBrain(row?.data);
  const all = await db.select().from(schema.socialAccount).where(eq(schema.socialAccount.userId, d.userId));
  const accounts = all.filter((a) => (d.data.targets ?? []).includes(a.id));
  const problems = await checkDraft(d, accounts);
  if (problems.length) throw new PublishError(problems.join(" "));
  if (accounts.length > PLANS[plan].accounts) throw new PublishError(`${PLANS[plan].name} posts to ${PLANS[plan].accounts} accounts at a time. Pick fewer accounts, or upgrade in Settings.`);
  // 2 credits per account; given back if the post fails
  let receipt: string;
  try { receipt = await spendCredits(d.userId, "publish", accounts.map((a) => a.platform).join(","), accounts.length); }
  catch (e) { throw new PublishError(e instanceof LimitError ? e.message : "Couldn't check your credits."); }

  const attempts = (d.data.publish?.attempts ?? 0) + 1;
  let state: PublishState = { provider: "zernio", status: "publishing", at: new Date().toISOString(), attempts };
  await save(d, { ...d.data, publish: state });
  try {
    const body = await buildPost(d, brain, accounts);
    const { post } = await createPost({ ...body, publishNow: true }, `presence-${d.id}-${attempts}`);
    state = { ...stateFrom(post, state), at: state.at, attempts };
    if (state.status === "failed") await refundCredits(receipt);
  } catch (e) {
    await refundCredits(receipt);
    const msg = e instanceof ZernioError || e instanceof PublishError ? e.message : e instanceof Error ? e.message : "Publishing failed.";
    state = { ...state, status: "failed", error: msg };
  }
  const posted = state.status === "published" || state.status === "partial";
  await save(d, { ...d.data, publish: state }, posted ? { status: "posted", postedAt: new Date() } : {});
  return state;
}

/** Re-reads a post that was still publishing. */
export async function refreshPublish(d: Draft) {
  const st = d.data.publish;
  if (!st?.postId || st.status !== "publishing") return st;
  const post = await getPost(st.postId);
  const next = stateFrom(post, st);
  const posted = next.status === "published" || next.status === "partial";
  await save(d, { ...d.data, publish: next }, posted && d.status !== "posted" ? { status: "posted", postedAt: new Date() } : {});
  return next;
}

/** Pulls likes, comments, impressions etc. for a published draft into its metrics. */
export async function syncAnalytics(d: Draft) {
  const st = d.data.publish;
  if (!st?.postId) return null;
  const r = await postAnalytics(st.postId);
  if (r.pending) return null;
  const all = r.platformAnalytics?.length ? r.platformAnalytics.map((p) => p.analytics ?? {}) : [r.analytics ?? {}];
  const sum = (k: keyof NonNullable<typeof r.analytics>) => all.reduce((s, m) => s + (Number(m[k]) || 0), 0);
  const metrics = {
    impressions: sum("impressions"), reach: sum("reach"), views: sum("views"), likes: sum("likes"),
    comments: sum("comments"), shares: sum("shares") + sum("reposts"), saves: sum("saves"),
    enteredAt: new Date().toISOString(), source: "zernio" as const,
  };
  await save(d, { ...d.data, metrics, publish: { ...st, syncedAt: new Date().toISOString() } });
  return metrics;
}

// ------------------------------------------------------------- background loop
const ANALYTICS_EVERY_MS = 6 * 3600_000;
type Loop = { timer?: NodeJS.Timeout; running: boolean; lastRun?: string; lastError?: string };
const g = globalThis as unknown as { __presencePublisher?: Loop };

export function publisherStatus() {
  return { enabled: zernioEnabled(), running: !!g.__presencePublisher, lastRun: g.__presencePublisher?.lastRun, lastError: g.__presencePublisher?.lastError };
}

/** One pass: publish what's due, check posts still publishing, refresh analytics. */
export async function tick() {
  if (!zernioEnabled()) return { published: 0 };
  const now = new Date();
  const due = await db.select().from(schema.draft).where(and(eq(schema.draft.status, "scheduled"), lte(schema.draft.scheduledAt, now)));
  let published = 0;
  for (const d of due) {
    if (!d.data.autoPost) continue;
    const st = d.data.publish;
    if (st?.status === "publishing" || st?.status === "published" || st?.status === "partial") continue;
    if (st?.status === "failed" && (st.attempts ?? 0) >= 3) continue; // stop retrying; the user sees the error
    try { await publishDraft(d.id); published++; } catch (e) { console.error("publish failed", d.id, e); }
  }
  const all = await db.select().from(schema.draft).where(ne(schema.draft.status, "draft"));
  for (const d of all) {
    if (!d.data.publish) continue;
    try {
      if (d.data.publish?.status === "publishing") await refreshPublish(d);
      const st = d.data.publish;
      const fresh = st?.syncedAt && now.getTime() - new Date(st.syncedAt).getTime() < ANALYTICS_EVERY_MS;
      const recent = d.postedAt && now.getTime() - d.postedAt.getTime() < 30 * 86400_000;
      if (st?.postId && (st.status === "published" || st.status === "partial") && !fresh && recent) await syncAnalytics(d);
    } catch (e) { console.error("publisher sync failed", d.id, e); }
  }
  return { published };
}

/** Started once per server process (see instrumentation.ts). Production: run tick() from a worker or cron instead. */
export function startPublisher(everyMs = 60_000) {
  if (g.__presencePublisher) return;
  const state: Loop = { running: false };
  const run = async () => {
    if (state.running) return;
    state.running = true;
    try { await tick(); await (await import("@/lib/autopilot")).runAutopilot(); state.lastError = undefined; } catch (e) { state.lastError = e instanceof Error ? e.message : String(e); }
    state.lastRun = new Date().toISOString();
    state.running = false;
  };
  state.timer = setInterval(run, everyMs);
  state.timer.unref?.();
  g.__presencePublisher = state;
  setTimeout(run, 5000);
}
