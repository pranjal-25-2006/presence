"""Built-in clip planner that needs no API key.

Used when ANTHROPIC_API_KEY is not set. It is a set of simple rules, not AI, so it picks
decent but plain clips. It writes the same plan.json the Claude planner writes.

Rules:
  - split the transcript into sentences, then try every run of whole sentences that fits the length limits
  - score a run by its opening sentence (questions, numbers, "you", strong opener words), how much is said per
    second, and whether it ends on a finished sentence
  - take the best runs that don't overlap
  - highlight numbers and long words; add text-card B-roll on sentences that contain numbers
The user's brief can set clip count, length, caption style, and turn sound effects or B-roll off.
"""
import json
import re
import sys
from pathlib import Path

OPENERS = {"why", "how", "what", "most", "never", "stop", "nobody", "everyone", "everybody", "the", "this", "if", "you",
           "your", "imagine", "here's", "secret", "biggest", "best", "worst", "one"}
STYLE_WORDS = {"karaoke": "karaoke", "hormozi": "hormozi", "punch": "hormozi", "boxed": "boxed", "box": "boxed",
               "minimal": "minimal", "bold": "bold_pop", "pop": "bold_pop"}


def sentences(words):
    out, cur = [], []
    for w in words:
        cur.append(w)
        if w["w"].endswith((".", "?", "!")) or len(cur) >= 40:
            out.append(cur)
            cur = []
    if cur:
        out.append(cur)
    return out


def opener_score(sent):
    text = " ".join(w["w"] for w in sent).lower()
    first = re.sub(r"[^\w']", "", sent[0]["w"].lower())
    s = 0.0
    if text.rstrip().endswith("?"):
        s += 3
    if re.search(r"\d", text):
        s += 2
    if first in OPENERS:
        s += 2
    if " you" in f" {text}":
        s += 1
    if len(sent) <= 14:
        s += 1     # short, punchy opening line
    return s


def read_brief(brief, default_style):
    b = (brief or "").lower()
    opts = {"count": 3, "min": 18.0, "max": 50.0, "style": default_style, "sfx": True, "broll": True,
            "music": "auto", "emojis": True, "pictures": True}
    m = re.search(r"(\d+)\s*(clips|reels|shorts|videos)", b)
    if m:
        opts["count"] = max(1, min(10, int(m.group(1))))
    m = re.search(r"(?:under|max|less than|upto|up to)\s*(\d+)\s*(?:s|sec|seconds)", b)
    if m:
        opts["max"] = max(10.0, float(m.group(1)))
        opts["min"] = min(opts["min"], opts["max"] * 0.5)
    m = re.search(r"(\d+)\s*(?:-|to)\s*(\d+)\s*(?:s|sec|seconds)", b)
    if m:
        opts["min"], opts["max"] = float(m.group(1)), float(m.group(2))
    for k, v in STYLE_WORDS.items():
        if re.search(rf"\b{k}\b", b):
            opts["style"] = v
            break
    if re.search(r"no (sound|sfx|effects)", b):
        opts["sfx"] = False
    if re.search(r"no (b-?roll|cutaways)", b):
        opts["broll"] = False
    if re.search(r"no (music|song|background music)", b):
        opts["music"] = "none"
    for mood in ("chill", "upbeat", "cinematic", "hype"):
        if re.search(rf"\b{mood}\b", b):
            opts["music"] = mood
    if re.search(r"no emojis?", b):
        opts["emojis"] = False
    if re.search(r"no (pictures|images|photos|b-?roll)", b):
        opts["pictures"] = False
    return opts


def plan(words, brief="", default_style="bold_pop", whole=False):
    """whole=True: the entire video becomes one polished clip (talking-head and UGC templates)."""
    o = read_brief(brief, default_style)
    if whole:
        o["count"], o["min"], o["max"] = 1, 0.0, 1e9
    sents = sentences(words)
    cands = []
    if whole and words:
        sents_all = sentences(words)
        cands.append((99, words[0]["i"], words[-1]["i"], words[0]["s"], words[-1]["e"], 0))
        sents = sents_all
    for i in range(len(sents)):
        for j in range(i, len(sents)):
            a, b = sents[i][0], sents[j][-1]
            dur = b["e"] - a["s"]
            if dur > o["max"]:
                break
            if dur < o["min"]:
                continue
            n_words = sum(len(s) for s in sents[i:j + 1])
            ends_clean = sents[j][-1]["w"].endswith((".", "?", "!"))
            score = opener_score(sents[i]) * 2 + min(3.5, n_words / dur) + (1.5 if ends_clean else 0)
            cands.append((score, a["i"], b["i"], a["s"], b["e"], i))
    cands.sort(reverse=True)
    chosen = []
    for c in cands:
        if all(c[4] <= x[3] - 0.5 or c[3] >= x[4] + 0.5 for x in chosen):
            chosen.append(c)
        if len(chosen) >= o["count"]:
            break
    if not chosen and words:
        # short video: nothing fits the length limits, so the whole thing becomes one clip
        chosen = [(0, words[0]["i"], words[-1]["i"], words[0]["s"], words[-1]["e"], 0)]
    chosen.sort(key=lambda c: c[3])
    clips = []
    for score, s_i, e_i, s_t, e_t, si in chosen:
        cw = [w for w in words if s_i <= w["i"] <= e_i]
        first = sents[si]
        hook_words = [re.sub(r"[^\w'%$-]", "", w["w"]) for w in first[:7]]
        hook = " ".join(x for x in hook_words if x)
        hi = [w["i"] for w in cw if re.search(r"\d", w["w"]) or len(re.sub(r"\W", "", w["w"])) >= 8]
        hi = hi[: max(1, len(cw) // 6)]
        broll = []
        if o["broll"]:
            for sent in sents:
                if sent[0]["i"] < s_i or sent[-1]["i"] > e_i or sent[0]["s"] - s_t < 3:
                    continue
                nums = [w for w in sent if re.search(r"\d", w["w"])]
                if nums and len(broll) < 2:
                    w0 = nums[0]
                    k = sent.index(w0)
                    text = " ".join(x["w"] for x in sent[max(0, k - 1):k + 3]).upper()
                    text = re.sub(r"[^\w%$·,' -]", "", text)[:28]
                    broll.append({"at_word": w0["i"], "seconds": 1.4, "kind": "card", "query": "", "text": text})
        clips.append({
            "start_word": s_i, "end_word": e_i, "hook": hook, "title": hook,
            "why": f"Rule-based pick: opening score {opener_score(first):.0f}, {e_t - s_t:.0f}s, ends on a full sentence.",
            "highlight_words": hi, "caption_style": o["style"], "broll": broll, "sfx": o["sfx"],
            "options": {"music": o["music"], "emojis": o["emojis"], "pictures": o["pictures"]},
        })
    return {"clips": clips, "planner": "built-in rules (no API key)"}


if __name__ == "__main__":
    work = Path(sys.argv[1])
    brief = sys.argv[2] if len(sys.argv) > 2 else ""
    style = sys.argv[3] if len(sys.argv) > 3 else "bold_pop"
    words = json.loads((work / "words.json").read_text(encoding="utf-8"))["words"]
    p = plan(words, brief, style)
    (work / "plan.json").write_text(json.dumps(p, indent=1, ensure_ascii=False), encoding="utf-8")
    for c in p["clips"]:
        print(c["hook"], c["start_word"], c["end_word"], c["caption_style"], len(c["broll"]))
