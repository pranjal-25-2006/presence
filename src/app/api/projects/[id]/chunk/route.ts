import fs from "node:fs";
import path from "node:path";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { apiUser, bad, projectDir, unauthorized } from "@/lib/server";

// Resumable upload in chunks, so a dropped connection never loses a take.
//   GET  ?name=take.webm            -> { size } bytes already on the server (resume from here)
//   PUT  ?name=take.webm&offset=N   -> body is the next chunk; must start exactly at the current size
const MAX_BYTES = 2 * 1024 * 1024 * 1024;
const EXT = /\.(mp4|mov|m4v|webm|mkv)$/i;

async function target(req: Request, id: string, userId: string) {
  const p = await db.query.project.findFirst({ where: and(eq(schema.project.id, id), eq(schema.project.userId, userId)) });
  if (!p) return { error: bad("Video not found", 404) };
  if (p.status !== "waiting_upload") return { error: bad("This video has already started editing.", 409) };
  const u = new URL(req.url);
  const original = u.searchParams.get("name") || "source.mp4";
  const ext = (original.match(EXT)?.[0] || ".mp4").toLowerCase();
  const reference = u.searchParams.get("kind") === "reference";
  const index = Math.max(0, Math.min(19, Number(u.searchParams.get("index") || 0) | 0));
  const name = reference ? `reference${ext}` : `source_${String(index).padStart(2, "0")}${ext}`;
  return { p, file: path.join(projectDir(id), name), name, reference };
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await apiUser();
  if (!me) return unauthorized();
  const t = await target(req, (await params).id, me.id);
  if ("error" in t) return t.error;
  return Response.json({ size: fs.existsSync(t.file) ? fs.statSync(t.file).size : 0 });
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await apiUser();
  if (!me) return unauthorized();
  const { id } = await params;
  const t = await target(req, id, me.id);
  if ("error" in t) return t.error;
  const offset = Number(new URL(req.url).searchParams.get("offset") || 0);
  const have = fs.existsSync(t.file) ? fs.statSync(t.file).size : 0;
  if (offset !== have) return Response.json({ error: "Out of order", size: have }, { status: 409 });
  const chunk = Buffer.from(await req.arrayBuffer());
  if (have + chunk.length > MAX_BYTES) return bad("Files up to 2 GB for now.", 413);
  if (offset === 0) {
    // a new upload replaces this file (a retake replaces the earlier take)
    const stem = t.name.replace(/\.\w+$/, "");
    for (const f of fs.readdirSync(projectDir(id))) if (f.replace(/\.\w+$/, "") === stem) fs.rmSync(path.join(projectDir(id), f), { force: true });
  }
  fs.appendFileSync(t.file, chunk);
  if (t.reference) {
    if (t.p.referenceFile !== t.name) await db.update(schema.project).set({ referenceFile: t.name, updatedAt: new Date() }).where(eq(schema.project.id, id));
  } else if (!t.p.sourceFiles.includes(t.name)) {
    const stem = t.name.replace(/\.\w+$/, "");
    const files = [...t.p.sourceFiles.filter((f) => f.replace(/\.\w+$/, "") !== stem), t.name].sort();
    await db.update(schema.project).set({ sourceFiles: files, updatedAt: new Date() }).where(eq(schema.project.id, id));
  }
  return Response.json({ size: have + chunk.length });
}
