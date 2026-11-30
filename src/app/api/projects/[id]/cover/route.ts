import fs from "node:fs";
import path from "node:path";
import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { COVER_SIZE, coverHtml, frameDataUri } from "@/lib/cover";
import { ASPECT_DIR } from "@/lib/jobs";
import { renderHtmlPng } from "@/lib/render";
import { userFileDataUri } from "@/lib/files";
import { apiUser, bad, loadBrain, projectDir, recordUsage, unauthorized } from "@/lib/server";

// GET ?clip=1&aspect=9:16|4:5|1:1|16:9&title=…  -> a cover / thumbnail PNG for that clip
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const me = await apiUser();
  if (!me) return unauthorized();
  const { id } = await params;
  const p = await db.query.project.findFirst({ where: and(eq(schema.project.id, id), eq(schema.project.userId, me.id)) });
  if (!p) return bad("Video not found", 404);
  if (p.status !== "done") return bad("Wait until the video is ready.", 409);
  const u = new URL(req.url);
  const n = Math.max(1, Number(u.searchParams.get("clip") || 1) | 0);
  const aspect = COVER_SIZE[u.searchParams.get("aspect") || ""] ? u.searchParams.get("aspect")! : p.aspect;
  const { w, h } = COVER_SIZE[aspect];
  const clips = await db.select().from(schema.clip).where(eq(schema.clip.projectId, id)).orderBy(asc(schema.clip.idx));
  const c = clips[n - 1];
  if (!c) return bad("Clip not found", 404);
  const title = (u.searchParams.get("title") || c.hook || p.name).slice(0, 70);

  // the frame: from the original (no captions) at the clip's start, else from the edited clip
  const dir = projectDir(id);
  let frameFile = "";
  let t = 1.2;
  try {
    const render = JSON.parse(fs.readFileSync(path.join(dir, "work", "render.json"), "utf8")) as { clip: string; source_start: number }[];
    const r = render.find((x) => x.clip === c.file);
    const src = p.sourceFiles[0] ? path.join(dir, p.sourceFiles[0]) : "";
    if (r && src && fs.existsSync(src)) { frameFile = src; t = r.source_start + 1.2; }
  } catch { /* footage recipes have no render.json */ }
  if (!frameFile) {
    const sub = aspect !== p.aspect && p.formats[aspect] === "done" ? ASPECT_DIR(aspect) : "";
    frameFile = path.join(dir, "out", sub, c.file);
    t = Math.min(1.5, (c.seconds ?? 3) / 2);
  }
  if (!fs.existsSync(frameFile)) return bad("The video file is missing.", 404);
  const { brain } = await loadBrain(me);
  try {
    const frame = await frameDataUri(frameFile, t, w, h);
    const png = await renderHtmlPng(coverHtml({ frame, title, kit: brain.kit, aspect, headshot: await userFileDataUri(me.id, brain.kit.headshot) }), w, h);
    await recordUsage(me.id, "render", "cover", { costUsd: 0.001 });
    const name = `${p.name.replace(/[^\w -]/g, "").slice(0, 40) || "cover"}-${ASPECT_DIR(aspect)}.png`;
    return new Response(new Uint8Array(png), { headers: { "Content-Type": "image/png", "Content-Disposition": `${u.searchParams.has("download") ? "attachment" : "inline"}; filename="${name}"`, "Cache-Control": "no-store" } });
  } catch (e) {
    return bad(e instanceof Error ? `Cover failed: ${e.message}` : "Cover failed", 500);
  }
}
