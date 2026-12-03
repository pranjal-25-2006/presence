// npx tsx scripts/test-moments.mts
import { findMoments, terms } from "../src/lib/moments";
let fails = 0;
const check = (ok: boolean, label: string) => { console.log((ok ? "PASS " : "FAIL ") + label); if (!ok) fails++; };
const say = (text: string) => text.split(" ").map((w, i) => ({ i, w, s: i * 0.4 }));
const words = say("so the first thing about hiring is you hire slow and fire fast. later we talk about pricing your product and how sales calls go wrong when you pitch too early");
check(terms("how do I hire people").join() === "hire,people", "little words are dropped");
const a = findMoments(words, "hiring");
check(a.length === 1 && a[0].text.includes("hiring") && a[0].text.includes("hire"), "hiring finds hire and hiring once, not twice");
const b = findMoments(words, "sales calls");
check(b[0]?.text.includes("sales calls") && b[0].at > 5, "two words said together come first, with their time");
check(findMoments(words, "kubernetes").length === 0, "nothing said, nothing found");
check(findMoments([], "hire").length === 0, "empty transcript is fine");
console.log(fails ? `${fails} FAILED` : "ALL PASSED");
process.exit(fails ? 1 : 0);
