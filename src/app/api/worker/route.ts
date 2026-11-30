// The video worker's private door: the hosted web server asks for transcripts, edits and finished
// files here with the shared WORKER_SECRET. Never used by browsers.
import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { eq } from "drizzle-orm";
import { db, dbReady, schema } from "@/db";
import { ASPECT_DIR, readEdits, readWorkJson, startEdit, transcriptText } from "@/lib/jobs";
import { projectDir } from "@/lib/server";
import { workerAuthorized } from "@/lib/worker";

export const dynamic = "force-dynamic";
const ID = /^[0-9a-f-]{36}$/;
const deny = () => Response.json({ error: "Unauthorized" }, { status: 401 });
const bad = () => Response.json({ error: "Bad request" }, { status: 400 });

export async function POST(req: Request) {
  if (!workerAuthorized(req)) return deny();
  await dbReady;
  const b = await req.json().catch(() => ({}));
  const id = String(b.id ?? "");
  switch (b.op) {
    case "edits": return ID.test(id) ? Response.json({ edits: readEdits(id) }) : bad();
    case "transcript": return ID.test(id) ? Response.json({ text: transcriptText(id) }) : bad();
    case "work": return ID.test(id) ? Response.json({ data: readWorkJson(id, String(b.name)) }) : bad();
    case "startEdit": {
      if (!ID.test(id)) return bad();
      const p = await db.query.project.findFirst({ where: eq(schema.project.id, id) });
      if (!p) return Response.json({ error: "Video not found" }, { status: 404 });
      await startEdit(id, Math.max(1, Number(b.clip) | 0), String(b.message ?? "").slice(0, 4000));
      return Response.json({ ok: true });
    }
    case "remove": {
      for (const x of Array.isArray(b.ids) ? b.ids : []) if (typeof x === "string" && ID.test(x)) fs.rmSync(projectDir(x), { recursive: true, force: true });
      return Response.json({ ok: true });
    }
    default: return bad();
  }
}

// GET ?id=&aspect=&file=clip_01.mp4 -> the finished clip (for publishing)
export async function GET(req: Request) {
  if (!workerAuthorized(req)) return deny();
  await dbReady;
  const u = new URL(req.url);
  const id = u.searchParams.get("id") ?? "", file = u.searchParams.get("file") ?? "", aspect = u.searchParams.get("aspect") ?? "";
  if (!ID.test(id) || !/^clip_\d{2}\.mp4$/.test(file)) return bad();
  const p = await db.query.project.findFirst({ where: eq(schema.project.id, id) });
  if (!p) return new Response("Not found", { status: 404 });
  const sub = aspect && aspect !== p.aspect && ["4:5", "1:1", "9:16", "16:9"].includes(aspect) ? ASPECT_DIR(aspect) : "";
  const f = path.join(projectDir(id), "out", sub, file);
  if (!fs.existsSync(f)) return new Response("Not found", { status: 404 });
  return new Response(Readable.toWeb(fs.createReadStream(f)) as ReadableStream, { headers: { "Content-Type": "video/mp4", "Content-Length": String(fs.statSync(f).size) } });
}
