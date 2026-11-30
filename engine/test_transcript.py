"""Tests for transcript edits (pipeline.clip_words / pipeline.transcript). python test_transcript.py"""
import os
import sys
import tempfile
from pathlib import Path

os.environ.setdefault("EDITMATE_WORK", tempfile.mkdtemp())
os.environ.setdefault("EDITMATE_OUT", tempfile.mkdtemp())
sys.path.insert(0, str(Path(__file__).parent))
import pipeline  # noqa: E402

text = "so the best way um to grow is to post every single week".split()
words = [{"i": k, "w": t, "s": k * 0.4, "e": k * 0.4 + 0.3} for k, t in enumerate(text)]
clip = {"start_word": 1, "end_word": 12, "options": {}}
fails = 0


def check(cond, label):
    global fails
    print(("PASS " if cond else "FAIL ") + label)
    fails += 0 if cond else 1


kept = [w["w"] for w in pipeline.clip_words(clip, words)[0]]
check("um" not in kept and kept[0] == "the", "plain clip: filler removed, range respected")

clip["options"] = {"drop_words": [10, 11], "keep_words": [4], "fix_words": {"12": "week!"}}
cw, rep = pipeline.clip_words(clip, words)
kept = [w["w"] for w in cw]
check("every" not in kept and "single" not in kept, "dropped words are cut")
check("um" in kept, "kept word comes back even though it is a filler")
check(kept[-1] == "week!", "caption fix replaces the text")
check(next(w for w in cw if w["w"] == "week!").get("cut_before") is True, "a cut starts a new run (no gap left in the audio)")
check(rep["user_cut"] == 2 and rep["fixed"] == 1, "report counts user edits")

t = pipeline.transcript(clip, words, context=1)
st = {w["i"]: w["state"] for w in t["words"]}
check(st[0] == "outside" and st[10] == "cut" and st[4] == "kept" and st[2] == "kept", "transcript states")
check(next(w for w in t["words"] if w["i"] == 4).get("back") is True, "brought-back words are marked")

print("ALL PASSED" if not fails else f"{fails} FAILED")
sys.exit(1 if fails else 0)
