// Files attached in a prompt box (documents and images; videos go straight into a video project).
// Kept in the database with the text pulled out once (see src/lib/files.ts), so Pip can write from
// them, mine ideas, learn the user's voice or answer questions about them on any server.
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import zlib from "node:zlib";
import { getFile, MAX_UPLOAD, putFile } from "@/lib/files";

const run = promisify(execFile);
export const MAX_ATTACHMENT = MAX_UPLOAD;

export type Attachment = { id: string; name: string; kind: "doc" | "image"; mime: string; ext: string; size: number; chars: number; created: number };
export type LoadedAttachment = Attachment & { text: string; data?: Buffer };

const IMAGE: Record<string, string> = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif" };
const DOC = new Set(["txt", "md", "markdown", "csv", "tsv", "json", "html", "htm", "pdf", "docx", "rtf", "srt", "vtt"]);

const at = (name: string) => `attachments/${name}`;

/** What kind of attachment a file name is, or null when unsupported. */
export function kindOf(name: string): "doc" | "image" | null {
  const ext = path.extname(name).slice(1).toLowerCase();
  return IMAGE[ext] ? "image" : DOC.has(ext) ? "doc" : null;
}

/** Text of a .docx: a zip whose word/document.xml holds the paragraphs. Small zip reader, no dependency. */
function docxText(buf: Buffer): string {
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0) throw new Error("Not a Word file.");
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  for (let k = 0; k < count; k++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20);
    const nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nlen);
    if (name === "word/document.xml") {
      const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
      const raw = buf.subarray(start, start + csize);
      const xml = (method === 8 ? zlib.inflateRawSync(raw) : raw).toString("utf8");
      return xml.replace(/<\/w:p>/g, "\n").replace(/<w:tab\/>/g, "\t").replace(/<w:br\/>/g, "\n").replace(/<[^>]+>/g, "")
        .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'");
    }
    p += 46 + nlen + xlen + clen;
  }
  throw new Error("No text found in this Word file.");
}

/** PDF text: poppler's pdftotext when the server has it (PDFTOTEXT or on the PATH), else a built-in reader (unpdf). */
async function pdfText(buf: Buffer): Promise<string> {
  const tmp = path.join(os.tmpdir(), `presence-${randomUUID()}.pdf`);
  fs.writeFileSync(tmp, buf);
  try {
    for (const bin of [process.env.PDFTOTEXT, "pdftotext", "C:/Program Files/Git/mingw64/bin/pdftotext.exe"].filter(Boolean) as string[]) {
      try {
        const { stdout } = await run(bin, ["-layout", "-enc", "UTF-8", tmp, "-"], { timeout: 60000, maxBuffer: 32 * 1024 * 1024 });
        return stdout;
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code === "ENOENT") continue;
        throw new Error("Couldn't read this PDF. Paste the text instead.");
      }
    }
  } finally {
    fs.rmSync(tmp, { force: true });
  }
  try {
    const { extractText, getDocumentProxy } = await import("unpdf");
    const { text } = await extractText(await getDocumentProxy(new Uint8Array(buf)), { mergePages: true });
    return Array.isArray(text) ? text.join("\n") : text;
  } catch {
    throw new Error("Couldn't read this PDF. Paste the text instead.");
  }
}

async function extract(ext: string, buf: Buffer): Promise<string> {
  if (ext === "pdf") {
    const t = await pdfText(buf);
    if (!t.trim()) throw new Error("Couldn't find text in this PDF (it may be scanned images). Paste the text instead.");
    return t;
  }
  if (ext === "docx") return docxText(buf);
  const s = buf.toString("utf8");
  if (ext === "html" || ext === "htm") return s.replace(/<(script|style)[\s\S]*?<\/\1>/gi, "").replace(/<br\s*\/?>|<\/p>|<\/h\d>|<\/li>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
  if (ext === "rtf") return s.replace(/\\par[d]?/g, "\n").replace(/\{\\[^{}]*\}|\\[a-z]+-?\d* ?|[{}]/g, "");
  if (ext === "srt" || ext === "vtt") return s.replace(/^\d+$|^[\d:.,]+ --> [\d:.,]+.*$|^WEBVTT.*$/gm, "").replace(/\n{2,}/g, "\n");
  return s;
}

export async function saveAttachment(userId: string, name: string, mime: string, data: Buffer): Promise<Attachment> {
  const kind = kindOf(name);
  if (!kind) throw new Error("Attach a document (PDF, Word, text, Markdown, CSV) or an image (PNG, JPG, WebP). Videos go into a new edit.");
  if (data.length > MAX_ATTACHMENT) throw new Error("That file is too big. Attach files under 4 MB, or paste the text instead.");
  const id = randomUUID();
  const ext = path.extname(name).slice(1).toLowerCase();
  let text = "";
  if (kind === "doc") {
    text = (await extract(ext, data)).replace(/\r/g, "").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
    if (!text) throw new Error("That file has no readable text.");
    // documents: only the text is needed later
    await putFile(userId, at(`${id}.txt`), Buffer.from(text, "utf8"), "text/plain");
  } else {
    await putFile(userId, at(`${id}.${ext}`), data, IMAGE[ext] ?? mime);
  }
  const meta: Attachment = { id, name: name.slice(0, 120), kind, mime: IMAGE[ext] ?? mime ?? "application/octet-stream", ext, size: data.length, chars: text.length, created: Date.now() };
  await putFile(userId, at(`${id}.json`), Buffer.from(JSON.stringify(meta)), "application/json");
  return meta;
}

export async function loadAttachments(userId: string, ids: unknown): Promise<LoadedAttachment[]> {
  if (!Array.isArray(ids)) return [];
  const out: LoadedAttachment[] = [];
  for (const id of ids.slice(0, 6)) {
    if (typeof id !== "string" || !/^[0-9a-f-]{36}$/.test(id)) continue;
    const m = await getFile(userId, at(`${id}.json`));
    if (!m) continue;
    const meta = JSON.parse(m.data.toString("utf8")) as Attachment;
    if (meta.kind === "doc") {
      const t = await getFile(userId, at(`${id}.txt`)) ?? await getFile(userId, at(`${id}.txt.cache`));
      out.push({ ...meta, text: t ? t.data.toString("utf8") : "" });
    } else {
      const img = await getFile(userId, at(`${id}.${meta.ext}`));
      if (img) out.push({ ...meta, text: "", data: img.data });
    }
  }
  return out;
}

// ------------------------------------------------------------- working with document text, no AI needed

const sentences = (text: string) => text.replace(/\s+/g, " ").split(/(?<=[.!?])\s+(?=[A-Z"“])/).map((s) => s.trim()).filter((s) => s.length >= 40 && s.length <= 220);

/** Idea seeds from the user's own document: the sentences that carry a lesson, a number, an opinion or a story. */
export function mineIdeas(text: string, pillars: string[], count = 8) {
  const score = (s: string) => {
    const t = s.toLowerCase();
    let n = 0;
    if (/\d/.test(s)) n += 2;
    if (/\b(i|we|my|our)\b/.test(t)) n += 1;
    if (/\b(learn(ed|t)|lesson|mistake|wrong|never|always|most people|stop|instead|the truth|nobody|secret|why|how)\b/.test(t)) n += 2;
    if (/\b(but|however|yet)\b/.test(t)) n += 1;
    if (/[?]$/.test(s)) n += 1;
    return n;
  };
  const seen = new Set<string>();
  const picks = sentences(text).map((s) => ({ s, n: score(s) })).filter((x) => x.n >= 2).sort((a, b) => b.n - a.n)
    .filter((x) => { const k = x.s.slice(0, 40).toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, count);
  return picks.map(({ s }, k) => {
    const t = s.toLowerCase();
    const type = /\d/.test(s) ? "data" : /\b(mistake|wrong|learn|lesson)\b/.test(t) ? "lesson" : /\b(i|we)\b/.test(t) && /\b(was|were|had|did)\b/.test(t) ? "story" : /\b(most people|stop|never|nobody|truth)\b/.test(t) ? "contrarian" : "lesson";
    const pillar = pillars.find((p) => t.includes(p.toLowerCase())) ?? pillars[k % Math.max(1, pillars.length)] ?? "";
    return { title: s.split(" ").slice(0, 9).join(" ").replace(/[,;:]$/, "") + (s.split(" ").length > 9 ? "…" : ""), hook: s, angle: `From your document: “${s}” Expand it with the story behind it.`, pillar, type, format: "linkedin" };
  });
}

/** Past posts in a document (separated by blank lines or "---"), for the Brand Brain's writing samples. */
export function postsFrom(text: string) {
  return text.split(/\n\s*(?:-{3,}|\*{3,}|_{3,})\s*\n|\n{2,}(?=\S)/).map((p) => p.trim()).filter((p) => p.length >= 80).slice(0, 20).map((p) => p.slice(0, 3000));
}

/** A short excerpt for prompts and replies. */
export function excerpt(a: LoadedAttachment, max = 60000) {
  return a.text.length > max ? `${a.text.slice(0, max)}\n[… cut at ${max} characters]` : a.text;
}
