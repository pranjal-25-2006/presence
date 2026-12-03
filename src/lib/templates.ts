// Rule-based fallbacks used when AI is not connected. They never invent content: they reuse the
// user's own words from the Brain and leave [brackets] for what only the user can fill in.
import type { BrainData } from "@/lib/brain";
import type { Slide } from "@/db/schema";

type Seed = { title: string; hook: string; angle: string; pillar: string; type: string; format?: string };

const short = (s: string, n = 90) => (s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, "") + "…" : s);
const first = (s: string) => s.split(/(?<=[.!?])\s+/)[0] ?? s;

export function templateIdeas(b: BrainData, count = 12): Seed[] {
  const out: Seed[] = [];
  const pillars = b.pillars.length ? b.pillars : ["your work"];
  const p = (i: number) => pillars[i % pillars.length];
  b.opinions.forEach((o, i) => out.push({ title: short(o, 70), hook: first(o), angle: `Your take: "${short(o, 160)}". Say why you believe it and what people get wrong.`, pillar: p(i), type: "contrarian", format: i % 2 ? "x" : "linkedin" }));
  b.wins.forEach((w, i) => out.push({ title: `What I learned: ${short(w, 60)}`, hook: first(w), angle: `Your win or lesson: "${short(w, 160)}". Tell what happened, what you did, and the lesson.`, pillar: p(i + 1), type: i % 2 ? "mistake" : "lesson", format: i % 3 === 0 ? "carousel" : "linkedin" }));
  if (b.story) out.push({ title: "How I got here", hook: first(b.story), angle: `Your career story, told as one turning point: "${short(b.story, 200)}"`, pillar: p(0), type: "story", format: "video" });
  pillars.forEach((pl, i) => {
    out.push({ title: `${i % 2 ? "5 mistakes" : "How to get started"} with ${pl}`, hook: `${i % 2 ? "Most people get " + pl + " wrong in the same 5 ways." : "If I had to start " + pl + " from zero, here's what I'd do."}`, angle: `A practical ${i % 2 ? "list" : "how-to"} on ${pl} for ${b.audience || "your audience"}, from your own experience.`, pillar: pl, type: i % 2 ? "list" : "howto", format: "carousel" });
    out.push({ title: `A myth about ${pl}`, hook: `The biggest myth about ${pl}: [the myth].`, angle: `Myth vs fact on ${pl}: name a belief your audience holds and what you've seen instead.`, pillar: pl, type: "myth", format: "video" });
    out.push({ title: `Where ${pl} is going`, hook: `Here's what I think happens to ${pl} in the next 2 years.`, angle: `A prediction about ${pl}, based on what you see in your work.`, pillar: pl, type: "prediction", format: "x" });
    out.push({ title: `Behind the scenes: ${pl} at ${b.company || "work"}`, hook: `What ${pl} actually looks like day to day at ${b.company || "my company"}.`, angle: `Show the real process behind ${pl}: one recent example.`, pillar: pl, type: "bts", format: "instagram" });
  });
  // interleave so the board mixes types
  const seen = new Set<string>();
  return out.filter((x) => (seen.has(x.title) ? false : (seen.add(x.title), true))).slice(0, count);
}

/** A structured draft built from the idea and the user's own words. Brackets mark what to fill in. */
export function templatePost(kind: string, idea: Seed, b: BrainData): { hooks: string[]; body: string } {
  const hooks = [idea.hook, `I used to think ${idea.title.toLowerCase().replace(/^what i learned: /, "")} was simple. [What changed your mind]`, `${b.audience ? `To every ${b.audience.split(/[,.]/)[0].toLowerCase()}:` : "Quick one:"} ${idea.title}.`];
  const close = b.kit.cta || "Follow for more";
  if (kind === "x") return { hooks, body: `${idea.hook}\n\n[One sentence: the reason, in your own words]` };
  if (kind === "thread") {
    return { hooks, body: [idea.hook + "\n\nA thread 🧵", "[Point 1: what most people believe]", "[Point 2: what you've actually seen]", "[Point 3: a short example from your work]", "[Point 4: what to do instead]", `That's it. ${close}.`].join("\n---\n") };
  }
  if (kind === "script") {
    return { hooks, body: `${idea.hook}\n\n[Say the one thing you want them to remember, in one sentence.]\n\n[Give one example from your own work. Keep it to three or four sentences.]\n\n[What should they do differently from today?]\n\n${close}.` };
  }
  const tags = kind === "instagram" && b.pillars.length ? "\n\n" + b.pillars.slice(0, 4).map((p) => "#" + p.replace(/[^\p{L}\p{N}]/gu, "")).join(" ") : "";
  // the angle often repeats the hook (a topic typed in by hand): say it once
  const angle = idea.angle.replace(/^Your (take|win or lesson|career story[^:]*): /, "").trim();
  const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const middle = angle && norm(angle) !== norm(idea.hook) && norm(angle) !== norm(idea.title) ? `${angle}\n\n` : "";
  return {
    hooks,
    body: `${idea.hook}\n\n${middle}[What happened: 2-3 short lines, a real moment]\n\n[What you learned or what you'd tell someone in the same spot]\n\n[One line takeaway]\n\n${close}.${tags}`,
  };
}

export function templateCarousel(idea: Seed, b: BrainData): { slides: Slide[]; caption: string } {
  const isList = ["list", "howto", "mistake", "myth"].includes(idea.type);
  const slides: Slide[] = [{ layout: "cover", kicker: b.pillars[0]?.toUpperCase() ?? "", title: idea.hook || idea.title, body: "Swipe →" }];
  if (isList) {
    for (let i = 1; i <= 5; i++) slides.push({ layout: "tip", kicker: String(i).padStart(2, "0"), title: `[Tip ${i}]`, body: "[One or two lines on why it matters]" });
  } else {
    slides.push({ layout: "tip", kicker: "THE SITUATION", title: "[What happened]", body: "[Set the scene in two lines]" });
    slides.push({ layout: "beforeafter", kicker: "", title: "What changed", body: "Before: [how it was] || After: [how it is now]" });
    slides.push({ layout: "framework", kicker: "HOW", title: "What I did", body: "[Step one] || [Step two] || [Step three]" });
    slides.push({ layout: "quote", kicker: "", title: "[The one line you want them to remember]", body: "" });
  }
  slides.push({ layout: "cta", kicker: "", title: b.kit.cta || "Follow for more", body: `${b.kit.name}${b.kit.handle ? " · " + b.kit.handle : ""}` });
  return { slides, caption: `${idea.hook}\n\n[One or two lines on what's inside]\n\n${b.kit.cta || "Follow for more"}.` };
}

/** Quotable lines from any text, without AI: sentences of 6-25 words, strongest first. */
export function pickQuotes(text: string, n = 6): string[] {
  const sentences = text.replace(/\s+/g, " ").split(/(?<=[.!?])\s+/).map((s) => s.trim());
  const strong = /\b(never|always|stop|start|most|nobody|everyone|best|worst|truth|secret|mistake|lesson|learn|wrong|right|why|because|instead)\b/i;
  return sentences
    .filter((s) => { const w = s.split(" ").length; return w >= 6 && w <= 25 && !s.includes("["); })
    .map((s) => ({ s, score: (strong.test(s) ? 2 : 0) + (s.split(" ").length <= 14 ? 1 : 0) + (/[!?]$/.test(s) ? 0.5 : 0) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, n)
    .map((x) => x.s);
}
