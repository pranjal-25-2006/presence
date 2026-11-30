"use client";
// Resumable chunked uploads into a video project, plus "start an edit from a prompt + video files"
// (used by the Studio and by every Pip prompt box).
import { api } from "@/lib/client";
import { detailsFromBrief, templateFor } from "@/lib/editTemplates";

export const CHUNK = 4 * 1024 * 1024;

/** Sends bytes to the server in order, retrying on network errors, resuming from what the server has. */
export class Uploader {
  queue: Blob[] = [];
  sent = 0;
  running = false;
  failed = 0;
  stopped = false;
  constructor(private projectId: string, private name: string, private onProgress: (sent: number, pending: number, failing: boolean) => void, private query = "") {}
  push(b: Blob) { this.queue.push(b); void this.pump(); }
  pending() { return this.queue.reduce((s, b) => s + b.size, 0); }
  async pump() {
    if (this.running) return;
    this.running = true;
    while (this.queue.length && !this.stopped) {
      let blob = this.queue[0];
      if (blob.size > CHUNK) { this.queue.splice(0, 1, blob.slice(0, CHUNK), blob.slice(CHUNK)); blob = this.queue[0]; }
      try {
        const r = await fetch(`/api/projects/${this.projectId}/chunk?name=${encodeURIComponent(this.name)}&offset=${this.sent}${this.query}`, { method: "PUT", body: blob });
        const j = await r.json().catch(() => ({}));
        if (r.status === 409 && typeof j.size === "number") {
          // the server has a different amount than we think: trust the server
          if (j.size > this.sent) { const skip = j.size - this.sent; this.sent = j.size; this.queue[0] = blob.slice(Math.min(skip, blob.size)); if (!this.queue[0].size) this.queue.shift(); }
          else throw new Error("resync");
          continue;
        }
        if (!r.ok) throw new Error(j.error || "upload failed");
        this.sent = j.size;
        this.queue.shift();
        this.failed = 0;
      } catch {
        this.failed++;
        this.onProgress(this.sent, this.pending(), true);
        await new Promise((res) => setTimeout(res, Math.min(15000, 800 * 2 ** this.failed)));
      }
      this.onProgress(this.sent, this.pending(), false);
    }
    this.running = false;
  }
  async done() {
    while (this.queue.length || this.running) { void this.pump(); await new Promise((r) => setTimeout(r, 300)); }
  }
}

/** Uploads files into a project one after another (source_00, source_01, …). */
export async function uploadFiles(id: string, files: File[], onPct: (pct: number, failing: boolean) => void) {
  const total = files.reduce((n, f) => n + f.size, 0) || 1;
  let done = 0;
  for (const [k, file] of files.entries()) {
    const up = new Uploader(id, file.name, (sent, _p, failing) => onPct((done + sent) / total, failing), `&index=${k}`);
    for (let o = 0; o < file.size; o += CHUNK) up.push(file.slice(o, o + CHUNK));
    await up.done();
    done += file.size;
  }
}

/**
 * A prompt plus video files -> a new edit, started. The template is picked from the words
 * ("turn my podcast into clips" -> Podcast → Clips), details are read from them ("cta: Try it free").
 * Returns the project id. Throws with a plain-words reason when something is missing.
 */
export async function startEditFromPrompt(message: string, files: File[], onPct: (pct: number, failing: boolean) => void) {
  let tpl = templateFor(message);
  if (tpl.input === "many" && files.length < 2) {
    throw new Error(`${tpl.name} is cut from several clips. Attach 2 to 12 clips, or say what else you want (e.g. “edit this talking video”).`);
  }
  if (tpl.reference) tpl = templateFor("talking head"); // the reference reel is added in the Studio
  const details = detailsFromBrief(message);
  const missing = (tpl.details ?? []).filter((f) => (f === "name" || f === "cta") && !details[f]);
  if (missing.length) throw new Error(`${tpl.name} needs the ${missing.map((m) => (m === "name" ? "product name" : "call to action")).join(" and ")}. Add it to your message, e.g. “product: Loopwork, cta: Try it free”.`);
  const words = message.replace(/\b\w+\s*:\s*/g, "").split(/[.,;\n]/)[0].trim().split(/\s+/).filter(Boolean);
  const name = details.name ? `${details.name} · ${tpl.name}` : words.length >= 2 ? words.slice(0, 7).join(" ") : `${tpl.name} · ${new Date().toLocaleDateString("en-GB")}`;
  const { id } = await api<{ id: string }>("/api/projects", { body: { name: name.charAt(0).toUpperCase() + name.slice(1, 60), formats: tpl.formats, template: tpl.id, details, brief: message } });
  await uploadFiles(id, files, onPct);
  await api(`/api/projects/${id}/start`, { method: "POST" });
  return { id, template: tpl };
}
