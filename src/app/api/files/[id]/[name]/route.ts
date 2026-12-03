import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { ASPECT_DIR } from "@/lib/jobs";
import { apiUser, projectDir, unauthorized } from "@/lib/server";

// Streams a finished clip with byte ranges (so the browser can seek). Owner only, or anyone holding
// the video's review link (?review=<token>) while that link is switched on.
//   ?aspect=9:16 for another format, ?download for a file download
export async function GET(req: Request, { params }: { params: Promise<{ id: string; name: string }> }) {
  const { id, name } = await params;
  if (!/^clip_\d{2}\.mp4$/.test(name)) return new Response("Not found", { status: 404 });
  const u = new URL(req.url);
  const review = u.searchParams.get("review");
  let p;
  if (review) {
    p = await db.query.project.findFirst({ where: and(eq(schema.project.id, id), eq(schema.project.reviewToken, review)) });
  } else {
    const me = await apiUser();
    if (!me) return unauthorized();
    p = await db.query.project.findFirst({ where: and(eq(schema.project.id, id), eq(schema.project.userId, me.id)) });
  }
  if (!p) return new Response("Not found", { status: 404 });
  const aspect = u.searchParams.get("aspect");
  const sub = aspect && aspect !== p.aspect && ["4:5", "1:1", "9:16", "16:9"].includes(aspect) ? ASPECT_DIR(aspect) : "";
  const file = path.join(projectDir(id), "out", sub, name);
  if (!fs.existsSync(file)) return new Response("Not found", { status: 404 });
  const size = fs.statSync(file).size;
  const base: Record<string, string> = { "Content-Type": "video/mp4", "Accept-Ranges": "bytes", "Cache-Control": "no-store" };
  if (u.searchParams.has("download")) {
    base["Content-Disposition"] = `attachment; filename="${p.name.replace(/[^\w -]/g, "")}-${ASPECT_DIR(aspect || p.aspect)}-${name}"`;
  }
  const m = req.headers.get("range")?.match(/bytes=(\d*)-(\d*)/);
  if (m) {
    const start = m[1] ? Number(m[1]) : 0;
    const end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    const stream = Readable.toWeb(fs.createReadStream(file, { start, end })) as ReadableStream;
    return new Response(stream, { status: 206, headers: { ...base, "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": String(end - start + 1) } });
  }
  const stream = Readable.toWeb(fs.createReadStream(file)) as ReadableStream;
  return new Response(stream, { headers: { ...base, "Content-Length": String(size) } });
}
