// A finished clip as a post: the caption comes from what the user actually says in it (AI when connected,
// otherwise their hook + their strongest line + their CTA), then it publishes like any other draft.
import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { aiEnabled, aiWrite, WRITER } from "@/lib/ai";
import { lintDraft, type BrainData } from "@/lib/brain";
import { mineIdeas } from "@/lib/attachments";
import type { Me } from "@/lib/server";
import { videoWork } from "@/lib/video";

/** The words spoken in clip n (talking edits); empty for footage edits. */
type Plan = { clips: { start_word: number; end_word: number; options?: { drop_words?: number[]; fix_words?: Record<string, string> } }[] };
type Words = { words: { i: number; w: string }[] };

export async function clipTranscript(projectId: string, n: number) {
  try {
    const [plan, w] = await Promise.all([videoWork<Plan>(projectId, "plan.json"), videoWork<Words>(projectId, "words.json")]);
    if (!plan || !w) return "";
    const c = plan.clips[n - 1];
    if (!c) return "";
    const drop = new Set(c.options?.drop_words ?? []);
    const fix = c.options?.fix_words ?? {};
    return w.words.filter((w) => w.i >= c.start_word && w.i <= c.end_word && !drop.has(w.i)).map((w) => fix[String(w.i)] ?? w.w).join(" ").replace(/\s+([,.!?])/g, "$1");
  } catch {
    return "";
  }
}

/** What the user said that a draft was made from: the clip for a video post, the whole take for a script. */
export async function sourceOf(d: { kind: string; data: { projectId?: string; clip?: number } }) {
  if (!d.data.projectId) return "";
  if (d.kind === "video") return clipTranscript(d.data.projectId, d.data.clip ?? 1);
  try {
    const w = await videoWork<Words>(d.data.projectId, "words.json");
    return w ? w.words.map((x) => x.w).join(" ") : "";
  } catch { return ""; }
}

export async function createVideoPost(me: Me, brain: BrainData, projectId: string, n: number) {
  const p = await db.query.project.findFirst({ where: and(eq(schema.project.id, projectId), eq(schema.project.userId, me.id)) });
  if (!p) throw new Error("Video not found");
  if (p.status !== "done") throw new Error("Wait until the video is ready.");
  const c = await db.query.clip.findFirst({ where: and(eq(schema.clip.projectId, projectId), eq(schema.clip.file, `clip_${String(n).padStart(2, "0")}.mp4`)) });
  if (!c) throw new Error("Clip not found");
  // one post per clip: opening the clip again gives back the caption already written (and any edits to it)
  const had = (await db.select({ id: schema.draft.id, data: schema.draft.data }).from(schema.draft)
    .where(and(eq(schema.draft.userId, me.id), eq(schema.draft.kind, "video")))).find((d) => d.data.projectId === projectId && (d.data.clip ?? 1) === n);
  if (had) return had.id;
  const said = await clipTranscript(projectId, n);
  const hook = (c.hook || p.name).trim();
  const cta = brain.kit.cta || "Follow for more";
  let body: string;
  let writtenBy = "template";
  if (aiEnabled() && said.length > 40) {
    const r = await aiWrite(me.id, brain, "instagram", {
      title: hook, hook, type: "lesson", pillar: brain.pillars[0] ?? "",
      angle: `A caption for my short video (Reels, TikTok, Shorts). Open with a line that makes people watch, add one or two short lines of context, then my call to action (“${cta}”), then 3 to 5 relevant hashtags on the last line. Use only what I actually say in the video:\n${said.slice(0, 4000)}`,
    });
    body = r.body;
    writtenBy = WRITER;
  } else {
    // their own words: the hook, the strongest line they say, their call to action
    const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
    const same = (a: string, b: string) => norm(a).split(" ").slice(0, 4).join(" ") === norm(b).split(" ").slice(0, 4).join(" ");
    const strong = mineIdeas(said, brain.pillars, 3).map((x) => x.hook);
    const fallback = said.split(/(?<=[.!?])\s+/).filter((s) => s.length > 30 && s.length < 200);
    const lines = [...strong, ...fallback];
    // an automatic hook is often just the clip's first words: then lead with their strongest line instead
    const hookIsOpening = !c.hook || same(said, hook);
    const first = hookIsOpening && lines[0] ? lines[0] : hook.replace(/[.!?]*$/, ".");
    const second = lines.find((l) => !same(l, first) && !same(l, hook)) ?? "";
    const tags = [...new Set(brain.pillars.map((x) => "#" + x.replace(/[^\p{L}\p{N}]+/gu, "")).filter((t) => t.length > 2))].slice(0, 4).join(" ");
    body = [first, second, cta, tags].filter(Boolean).join("\n\n");
  }
  const id = randomUUID();
  const data = { projectId, clip: n, writtenBy, flags: lintDraft(body, brain, said) };
  await db.insert(schema.draft).values({ id, userId: me.id, kind: "video", title: hook.slice(0, 200), body, original: body, data, pillar: brain.pillars[0] ?? "", ideaType: "lesson" });
  return id;
}
