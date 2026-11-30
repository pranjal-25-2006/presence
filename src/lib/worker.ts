// Video work on the hosted site. Whisper, ffmpeg and the Python engine can't run on Vercel, so a
// separate machine (the "video worker": this same app in Docker, see Dockerfile and WORKER.md) does it.
//
//   On Vercel:  VIDEO_WORKER_URL=https://your-worker  WORKER_SECRET=<random>
//   On worker:  WORKER_SECRET=<same>  (plus the same DATABASE_URL, BETTER_AUTH_SECRET, BETTER_AUTH_URL)
//
// The browser's video requests (/api/projects/*, /api/files/*) are forwarded to the worker by a rewrite
// in next.config.ts. Server code on Vercel that needs something from a video (a transcript, an edit,
// the finished file to publish) asks the worker through /api/worker with the shared secret.

export const WORKER_URL = (process.env.VIDEO_WORKER_URL || "").replace(/\/$/, "");
/** True on the web server when videos live on a separate worker. */
export const viaWorker = () => !!WORKER_URL;

export function workerAuthorized(req: Request) {
  const secret = process.env.WORKER_SECRET;
  return !!secret && secret.length >= 16 && req.headers.get("authorization") === `Bearer ${secret}`;
}

export async function workerCall<T>(op: string, body: Record<string, unknown> = {}): Promise<T> {
  const r = await fetch(`${WORKER_URL}/api/worker`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.WORKER_SECRET ?? ""}` },
    body: JSON.stringify({ op, ...body }),
    cache: "no-store",
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j as { error?: string }).error || "The video server didn't answer. Try again in a minute.");
  return j as T;
}

/** A finished clip's bytes from the worker (for publishing). */
export async function workerClip(projectId: string, aspect: string, file: string): Promise<Buffer | null> {
  const u = `${WORKER_URL}/api/worker?id=${encodeURIComponent(projectId)}&aspect=${encodeURIComponent(aspect)}&file=${encodeURIComponent(file)}`;
  const r = await fetch(u, { headers: { Authorization: `Bearer ${process.env.WORKER_SECRET ?? ""}` }, cache: "no-store" });
  if (!r.ok) return null;
  return Buffer.from(await r.arrayBuffer());
}
