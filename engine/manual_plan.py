"""Phase 0 stand-in for the Claude planner (no API key yet).
Clips were chosen by reading work/words.json; word indexes are found by phrase so the plan
survives small transcript changes. Writes work/plan.json in the same schema the planner uses."""
import json
import re
from pathlib import Path

WORK = Path(__file__).parent / "work"
words = json.loads((WORK / "words.json").read_text(encoding="utf-8"))["words"]
norm = lambda t: re.sub(r"[^\w%$]", "", t.lower())
toks = [norm(w["w"]) for w in words]


def find(phrase, after=0):
    p = [norm(x) for x in phrase.split()]
    for i in range(after, len(toks) - len(p) + 1):
        if toks[i:i + len(p)] == p:
            return i
    raise SystemExit(f"phrase not found: {phrase}")


CLIPS = [
    ("Most traders fail not because", "have a blueprint", "Why most traders never grow",
     "Most traders fail for this one reason", "Names the real problem in the first 3 seconds."),
    ("And revenge trade", "end of that is zero", "You can't take revenge on the market",
     "Revenge trading ends at zero", "Strong emotional line, relatable mistake."),
    ("Point number 5", "your biggest enemy", "Over-trading is your biggest enemy",
     "The disease that wipes small accounts", "Clear villain, ends on a punchline."),
    ("When you keep your expectations high", "the account and zero", "Follow the process daily",
     "Small account? Trust the process", "Motivational close that works on its own."),
]
HIGHLIGHT = {"fail", "profitable", "strategy", "blueprint", "small", "revenge", "zero", "never", "market",
             "overtrading", "disease", "enemy", "100", "30", "100", "365", "process", "daily", "skills", "time",
             "biggest", "wipe", "trading", "trade"}

plan = {"clips": []}
for start, end, hook, title, why in CLIPS:
    s = find(start)
    e = find(end, s) + len(end.split()) - 1
    plan["clips"].append({
        "start_word": s, "end_word": e, "hook": hook, "title": title, "why": why,
        "highlight_words": [i for i in range(s, e + 1) if toks[i] in HIGHLIGHT],
    })
    print(f"{hook}: words {s}-{e}, {words[s]['s']:.0f}s to {words[e]['e']:.0f}s")
(WORK / "plan.json").write_text(json.dumps(plan, indent=1), encoding="utf-8")
