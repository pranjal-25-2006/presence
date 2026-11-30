// Small browser-side helpers.
export async function api<T = Record<string, unknown>>(url: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const r = await fetch(url, {
    method: opts.method ?? (opts.body ? "POST" : "GET"),
    headers: opts.body ? { "Content-Type": "application/json" } : undefined,
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j as { error?: string }).error || `Request failed (${r.status})`);
  return j as T;
}

export const KIND_LABEL: Record<string, string> = {
  linkedin: "LinkedIn post", x: "X post", thread: "X thread", instagram: "Instagram caption",
  carousel: "Carousel", quote: "Quote card", script: "Video script", video: "Video post",
};

export const STATUS_LABEL: Record<string, string> = { draft: "Draft", approved: "Approved", scheduled: "Scheduled", posted: "Posted" };

export function fmtDate(d: string | Date | null | undefined, withTime = false) {
  if (!d) return "";
  const x = new Date(d);
  return x.toLocaleDateString("en-GB", { weekday: "short", month: "short", day: "numeric", ...(withTime ? { hour: "numeric", minute: "2-digit" } : {}) });
}

/** datetime-local value for a date */
export function toLocalInput(d: Date) {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Common starting points for posting times (not personal data: replaced by your own results once you have some). */
export const POST_TIMES: Record<string, { days: number[]; hour: number; why: string }> = {
  linkedin: { days: [2, 3, 4], hour: 9, why: "Weekday mornings, when people check LinkedIn before work" },
  carousel: { days: [2, 4], hour: 9, why: "Weekday mornings on LinkedIn" },
  x: { days: [1, 2, 3, 4, 5], hour: 12, why: "Lunchtime on weekdays" },
  thread: { days: [2, 4], hour: 12, why: "Lunchtime, mid-week" },
  instagram: { days: [3, 5, 6], hour: 19, why: "Evenings and weekends" },
  quote: { days: [1, 5], hour: 18, why: "Early evening" },
  script: { days: [3, 6], hour: 18, why: "Evenings for short video" },
};

/** Phone photos are often 5–12 MB: shrink a raster image to at most `max` px on its longest side
 *  (JPEG, or PNG when it has transparency) so it fits the 4 MB upload limit. SVGs and small files pass through. */
export async function shrinkImage(file: File, max = 1600): Promise<File> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size < 900 * 1024) return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * scale), h = Math.round(bmp.height * scale);
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    c.getContext("2d")!.drawImage(bmp, 0, 0, w, h);
    const png = file.type === "image/png";
    const blob = await new Promise<Blob | null>((res) => c.toBlob(res, png ? "image/png" : "image/jpeg", 0.88));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.\w+$/, png ? ".png" : ".jpg"), { type: blob.type });
  } catch {
    return file;
  }
}

/** The most one upload can be (the hosted server refuses bigger request bodies). */
export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
