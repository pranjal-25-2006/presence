import fs from "node:fs";
import path from "node:path";
import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { findMoments, type Word } from "@/lib/moments";
import { apiUser, projectDir, unauthorized } from "@/lib/server";

// GET ?q=… : the moments across this person's videos where those words are said.
// Lives under /api/projects so it runs where the video files are (the video worker, when one is set).
export async function GET(req: Request) {
  const me = await apiUser();
  if (!me) return unauthorized();
  const q = (new URL(req.url).searchParams.get("q") ?? "").trim().slice(0, 120);
  if (q.length < 2) return Response.json({ results: [] });
  const rows = await db.select().from(schema.project)
    .where(and(eq(schema.project.userId, me.id), eq(schema.project.status, "done"))).orderBy(desc(schema.project.createdAt)).limit(200);
  const results: { id: string; name: string; at: number; text: string; clip: number | null; score: number }[] = [];
  let searched = 0;
  for (const p of rows) {
    const work = path.join(projectDir(p.id), "work");
    let words: Word[] = [];
    try { words = JSON.parse(fs.readFileSync(path.join(work, "words.json"), "utf8")).words ?? []; } catch { continue; }
    searched++;
    let clips: { start_word: number; end_word: number }[] = [];
    try { clips = JSON.parse(fs.readFileSync(path.join(work, "plan.json"), "utf8")).clips ?? []; } catch { /* footage edits have no clips plan */ }
    for (const m of findMoments(words, q, 3)) {
      const k = clips.findIndex((c) => m.word >= c.start_word - 3 && m.word <= c.end_word);
      results.push({ id: p.id, name: p.name, at: m.at, text: m.text, clip: k >= 0 ? k + 1 : null, score: m.score });
    }
  }
  results.sort((a, b) => b.score - a.score);
  return Response.json({ results: results.slice(0, 20), searched }, { headers: { "Cache-Control": "no-store" } });
}
