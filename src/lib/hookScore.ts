// A hook score for a clip: how well its first seconds are likely to hold someone, from rules that short-form
// editors and creators agree on (open with a question, a number, a bold claim or "you"; get to the point in
// one short line; no warm-up; a length that fits Reels / Shorts). It scores the opening, it does not
// predict views, and the UI says so. Pure.

export type HookScore = { score: number; good: string[]; fix: string[] };

const WARMUP = /^(so|um+|uh+|okay|ok|alright|basically|hi|hello|hey|welcome|today i|in this video|let me|i just wanted to|i want to talk)\b/;

export function hookScore(said: string, seconds: number | null | undefined, title?: string | null): HookScore {
  const text = said.replace(/\s+/g, " ").trim();
  const good: string[] = [];
  const fix: string[] = [];
  if (!text) return { score: 0, good, fix: ["No speech to score. Footage edits are judged by the cut, not the opening line."] };
  let score = 40;
  const first = text.split(/(?<=[.!?])\s+/)[0] ?? text;
  const t = first.toLowerCase();
  const words = first.split(" ").filter(Boolean).length;

  if (/\?$/.test(first) || /^(why|how|what|who|when|where|is|are|do|does|did|can|would|should)\b/.test(t)) { score += 15; good.push("opens with a question"); }
  if (/\d/.test(first)) { score += 12; good.push("a number in the first line"); }
  if (/\b(you|your)\b/.test(t)) { score += 8; good.push("talks to the viewer (“you”)"); }
  if (/\b(stop|never|nobody|no one|most people|everyone|wrong|mistake|secret|truth|actually|don'?t)\b/.test(t)) { score += 12; good.push("a bold or contrarian claim"); }
  if (/^(i|we|my|when i|last (year|week|month))\b/.test(t) && /\b(was|were|had|lost|quit|started|failed|made)\b/.test(t)) { score += 8; good.push("opens on a story"); }
  if (words <= 14) { score += 8; good.push("gets to the point in one short line"); }
  else fix.push(`the first sentence is ${words} words: cut it to under 14`);
  if (WARMUP.test(t)) { score -= 20; fix.push("it starts with a warm-up (“so”, “hi”, “today I…”): cut to the first real sentence"); }
  if (title && title.trim()) { score += 5; good.push("a hook title on screen"); }
  else fix.push("add a hook title on screen (say “hook: …”)");
  if (seconds) {
    if (seconds >= 15 && seconds <= 60) { score += 7; good.push(`${Math.round(seconds)}s fits Reels, Shorts and TikTok`); }
    else if (seconds > 90) { score -= 8; fix.push(`at ${Math.round(seconds)}s it's long for short-form: try “under 45 seconds”`); }
    else if (seconds < 10) { score -= 5; fix.push("under 10 seconds can feel cut off"); }
  }
  if (!good.some((g) => /question|number|claim|story/.test(g))) fix.push("open with a question, a number or a bold claim");
  return { score: Math.max(5, Math.min(98, Math.round(score))), good, fix: fix.slice(0, 3) };
}
