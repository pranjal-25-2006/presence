// Zernio (formerly Late): one API for posting and analytics on Instagram, LinkedIn, X, YouTube, TikTok and more.
// Docs: https://docs.zernio.com. Without ZERNIO_API_KEY every publishing feature shows "Connect posting".
import fs from "node:fs";

const BASE = process.env.ZERNIO_BASE_URL || "https://zernio.com/api/v1";

export const zernioEnabled = () => !!process.env.ZERNIO_API_KEY;

export class ZernioError extends Error {
  constructor(message: string, public status: number, public body: unknown) { super(message); }
}

export { PLATFORMS } from "@/lib/platforms";

async function call<T>(method: string, path: string, body?: unknown, headers: Record<string, string> = {}): Promise<{ status: number; data: T }> {
  if (!zernioEnabled()) throw new ZernioError("Connect posting to enable this: add ZERNIO_API_KEY to .env.local and restart.", 503, null);
  const r = await fetch(BASE + path, {
    method,
    headers: { Authorization: `Bearer ${process.env.ZERNIO_API_KEY}`, ...(body ? { "Content-Type": "application/json" } : {}), ...headers },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(120_000),
  });
  const text = await r.text();
  let data: unknown = text;
  try { data = text ? JSON.parse(text) : {}; } catch { /* not JSON */ }
  if (r.status >= 400) {
    const d = data as { error?: string; message?: string };
    throw new ZernioError(d?.error || d?.message || `Posting service error (${r.status})`, r.status, data);
  }
  return { status: r.status, data: data as T };
}

// ------------------------------------------------------------- profiles and accounts
type Profile = { _id: string; name: string; externalId?: string };

/** One profile per Presence user, keyed by our user id. Reuses the existing one on 409. */
export async function ensureProfile(userId: string, name: string): Promise<string> {
  try {
    const { data } = await call<{ profile: Profile }>("POST", "/profiles", { name: `${name || "Presence user"} (${userId.slice(0, 8)})`, externalId: userId });
    return data.profile._id;
  } catch (e) {
    const existing = (e as ZernioError).body as { details?: { existingProfileId?: string } } | null;
    if (e instanceof ZernioError && e.status === 409 && existing?.details?.existingProfileId) return existing.details.existingProfileId;
    throw e;
  }
}

export async function connectUrl(platform: string, profileId: string, redirectUrl: string) {
  const q = new URLSearchParams({ profileId, redirect_url: redirectUrl });
  const { data } = await call<{ authUrl: string }>("GET", `/connect/${encodeURIComponent(platform)}?${q}`);
  return data.authUrl;
}

export type ZAccount = { _id: string; platform: string; username?: string; displayName?: string; isActive?: boolean; profileId?: string | { _id: string } };
export async function listAccounts(profileId: string) {
  const { data } = await call<{ accounts: ZAccount[] }>("GET", `/accounts?profileId=${encodeURIComponent(profileId)}`);
  return data.accounts ?? [];
}

// ------------------------------------------------------------- media
/** Uploads a file to the service's storage and returns its public URL for mediaItems. */
export async function uploadMedia(file: { name: string; contentType: string; data?: Buffer; path?: string }) {
  const size = file.data ? file.data.length : fs.statSync(file.path!).size;
  const { data } = await call<{ uploadUrl: string; publicUrl: string }>("POST", "/media/presign", { filename: file.name, contentType: file.contentType, size });
  const body = file.data ? new Uint8Array(file.data) : new Uint8Array(fs.readFileSync(file.path!));
  const put = await fetch(data.uploadUrl, { method: "PUT", headers: { "Content-Type": file.contentType }, body, signal: AbortSignal.timeout(600_000) });
  if (!put.ok) throw new ZernioError(`Media upload failed (${put.status})`, put.status, null);
  return data.publicUrl;
}

// ------------------------------------------------------------- posts
export type MediaItem = { url: string; type?: "image" | "video" | "gif" | "document"; altText?: string };
export type PlatformTarget = { platform: string; accountId: string; customContent?: string; customMedia?: MediaItem[]; platformSpecificData?: Record<string, unknown> };
export type ZPost = {
  _id: string; status: string;
  platforms?: { platform: string; accountId: string | { _id: string }; status?: string; platformPostUrl?: string; errorMessage?: string }[];
};

export async function createPost(body: { content?: string; title?: string; mediaItems?: MediaItem[]; platforms: PlatformTarget[]; publishNow?: boolean; tags?: string[]; metadata?: Record<string, string> }, idempotencyKey: string) {
  const { status, data } = await call<{ post: ZPost }>("POST", "/posts", body, { "Idempotency-Key": idempotencyKey });
  return { httpStatus: status, post: data.post };
}

export async function getPost(postId: string) {
  const { data } = await call<{ post: ZPost }>("GET", `/posts/${encodeURIComponent(postId)}`);
  return data.post;
}

// ------------------------------------------------------------- analytics
export type ZMetrics = { impressions?: number; reach?: number; views?: number; likes?: number; comments?: number; shares?: number; saves?: number; reposts?: number };
export async function postAnalytics(postId: string) {
  const { status, data } = await call<{ analytics?: ZMetrics; platformAnalytics?: { platform: string; analytics?: ZMetrics }[] }>("GET", `/analytics?postId=${encodeURIComponent(postId)}`);
  return { pending: status === 202, ...data };
}

/** Normalises the account id on a post's platform entry (may be populated or an id string). */
export const accountIdOf = (a: string | { _id: string }) => (typeof a === "string" ? a : a._id);
