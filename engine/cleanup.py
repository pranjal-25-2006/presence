"""Removes filler words and retakes from a clip's words. Rule-based, runs locally, no AI.

Retake: the speaker starts a line, stops, and says it again ("so the best way to... so the best
way to grow your account"). The first attempt is dropped and the last take kept.
Filler: "um", "uh", "erm" and similar. Whisper often drops these already; this catches the rest.

Removed words leave a hole that must become a cut even when the pause is short, so the word
after each hole is marked cut_before=True; pipeline.keep_intervals starts a new run there.
"""
import re

FILLERS = {"um", "umm", "uh", "uhh", "erm", "er", "ah", "hmm", "mm", "uhm"}


def norm(w):
    return re.sub(r"[^\w']", "", w.lower())


def remove_fillers(words):
    return [w for w in words if norm(w["w"]) not in FILLERS], sum(1 for w in words if norm(w["w"]) in FILLERS)


def remove_retakes(words, n=3, window_words=40, window_sec=10.0):
    """If the n words starting at i come back within the window, the speaker restarted:
    drop everything from i up to the restart. Repeat until stable. Also drops doubled words ("the the")."""
    toks = [norm(w["w"]) for w in words]
    drop = set()
    i = 0
    while i < len(words) - n:
        if i in drop or not all(toks[i:i + n]):
            i += 1
            continue
        hit = None
        for j in range(i + n, min(len(words) - n + 1, i + window_words)):
            if words[j]["s"] - words[i]["s"] > window_sec:
                break
            if toks[j:j + n] == toks[i:i + n]:
                hit = j          # keep looking: the last restart is the take to keep
        if hit is not None:
            drop.update(range(i, hit))
            i = hit
        else:
            i += 1
    for k in range(1, len(words)):   # stutters
        if toks[k] and toks[k] == toks[k - 1] and words[k]["s"] - words[k - 1]["e"] < 0.6:
            drop.add(k - 1)
    kept = [w for k, w in enumerate(words) if k not in drop]
    return kept, len(drop)


def clean(words, fillers=True, retakes=True):
    """Returns (kept_words, report). Kept words after a removed span get cut_before=True."""
    removed_ids = set()
    out = list(words)
    rep = {"fillers": 0, "retake_words": 0}
    if retakes:
        before = {w["i"] for w in out}
        out, rep["retake_words"] = remove_retakes(out)
        removed_ids |= before - {w["i"] for w in out}
    if fillers:
        before = {w["i"] for w in out}
        out, rep["fillers"] = remove_fillers(out)
        removed_ids |= before - {w["i"] for w in out}
    result, prev_i = [], None
    for w in out:
        w = dict(w)
        if prev_i is not None and any(prev_i < r < w["i"] for r in removed_ids):
            w["cut_before"] = True
        result.append(w)
        prev_i = w["i"]
    return result, rep


if __name__ == "__main__":
    demo = [{"i": k, "w": t, "s": k * 0.3, "e": k * 0.3 + 0.25} for k, t in enumerate(
        "so the best way um so the best way to grow your your account is uh simple".split())]
    kept, rep = clean(demo)
    print(" ".join(("|" if w.get("cut_before") else "") + w["w"] for w in kept), rep)
