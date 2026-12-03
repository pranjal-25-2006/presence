// "Find a moment": search what was said across a person's videos. Pure, so it runs anywhere and is
// easy to test. Words come from the engine's work/words.json ({ i, w, s } per word, s = seconds).

export type Word = { i: number; w: string; s: number };
export type Moment = { at: number; text: string; word: number; score: number };

const STOP = new Set("a an and are as at be but by do for from has have how i if in is it its me my of on or our so that the this to was we what when where which who why with you your".split(" "));
const norm = (x: string) => x.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}']+/gu, "").replace(/'s$|'/g, "");

/** The search's own terms: lowercase words, minus the little ones ("how", "the"). */
export function terms(query: string): string[] {
  const all = query.split(/\s+/).map(norm).filter(Boolean);
  const kept = all.filter((t) => !STOP.has(t));
  return [...new Set(kept.length ? kept : all)].slice(0, 8);
}

// "hiring" finds "hire", "hired" and "hires"; short words must match exactly
function matches(word: string, term: string) {
  if (word === term) return true;
  if (word.length < 4 || term.length < 4) return false;
  const stem = (x: string) => x.replace(/(ing|ed|es|s|er|ers|ly)$/, "").replace(/e$/, "");
  const a = stem(word), b = stem(term);
  return a.length >= 3 && (a === b || (a.length >= 5 && b.length >= 5 && (a.startsWith(b) || b.startsWith(a))));
}

/** The best few places in one transcript, each as a short quote with its time. */
export function findMoments(words: Word[], query: string, limit = 5, span = 14): Moment[] {
  const ts = terms(query);
  if (!ts.length || !words.length) return [];
  const norms = words.map((w) => norm(w.w));
  const hitAt = norms.map((w) => ts.findIndex((t) => matches(w, t)));
  const found: Moment[] = [];
  for (let k = 0; k < words.length; k++) {
    if (hitAt[k] < 0) continue;
    const lo = Math.max(0, k - Math.floor(span / 3)), hi = Math.min(words.length, lo + span);
    const seen = new Set<number>();
    let count = 0;
    for (let j = lo; j < hi; j++) if (hitAt[j] >= 0) { seen.add(hitAt[j]); count++; }
    // every different search word counts most, the same word again a little, and words said in order a bonus
    let inOrder = 0;
    for (let j = lo; j < hi - 1; j++) if (hitAt[j] >= 0 && hitAt[j + 1] === hitAt[j] + 1) inOrder++;
    const score = seen.size * 10 + Math.min(count, 4) + inOrder * 4 + (seen.size === ts.length ? 8 : 0);
    found.push({ at: Math.max(0, words[lo].s), word: words[lo].i, score, text: words.slice(lo, hi).map((w) => w.w.trim()).join(" ") });
  }
  // keep the best window around each spot, not five copies of the same sentence
  found.sort((a, b) => b.score - a.score || a.at - b.at);
  const out: Moment[] = [];
  for (const m of found) {
    if (out.some((o) => Math.abs(o.word - m.word) < span)) continue;
    out.push(m);
    if (out.length >= limit) break;
  }
  return out;
}

export const clock = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;
