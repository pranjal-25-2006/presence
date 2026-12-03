"""Tests for chat edits on footage videos (edit_reel.apply). python test_reel_edit.py"""
import copy
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import edit_reel  # noqa: E402

BASE = {
    "sources": {"c0": "a.mp4", "music": "m.wav"},
    "shots": [{"src": "c0", "in": 0.0, "out": 2.0}, {"src": "c0", "in": 3.0, "out": 3.4}],
    "title": {"text": "LOOPWORK", "accent": "20% OFF", "start": 0, "end": 1.9},
    "end_card": {"text": "TRY IT FREE", "accent": "@LOOPWORK", "seconds": 2.2},
    "music": {"src": "music", "under_speech": 0.9, "after_speech": 0.9},
    "sfx": "auto",
}
work = Path(tempfile.mkdtemp())
fails = 0


def check(cond, label):
    global fails
    print(("PASS " if cond else "FAIL ") + label)
    fails += 0 if cond else 1


p = copy.deepcopy(BASE)
r, ch = edit_reel.apply(p, "no music, change the title to Big Summer Sale and make it faster", work)
check(ch and "music" not in p and "music" not in p["sources"], "no music removes the track")
check(p["title"]["text"] == "BIG" and p["title"]["accent"] == "SUMMER SALE", "title text replaced, accent keeps the rest")
check(p["shots"][0]["out"] == 1.5 and p["shots"][1]["out"] == 3.45, "faster trims shots, never below 0.45s")
check(len(r) == 3, "one reply per instruction")

p = copy.deepcopy(BASE)
r, ch = edit_reel.apply(p, "end card: Join the waitlist; no sound effects", work)
check(p["end_card"]["text"] == "JOIN THE WAITLIST" and p["end_card"]["accent"] == "@LOOPWORK", "end card text replaced")
check(p["sfx"] == [], "sound effects removed")

p = copy.deepcopy(BASE)
r, ch = edit_reel.apply(p, "remove the title", work)
check(ch and "title" not in p, "title removed")

p = copy.deepcopy(BASE)
r, ch = edit_reel.apply(p, "make the sky purple", work)
check(not ch and "didn't get" in r[0], "unknown request is explained, nothing changes")

p = copy.deepcopy(BASE)
r, ch = edit_reel.apply(p, "add wipe transitions", work)
check(ch and p["transition"] == "wipe", "transitions can be added by name")
r, ch = edit_reel.apply(p, "smoother cuts", work)
check(p["transition"] == "dissolve", "smoother cuts means dissolves")
r, ch = edit_reel.apply(p, "no transitions", work)
check(p["transition"] == "cut", "no transitions goes back to cuts")

print("ALL PASSED" if not fails else f"{fails} FAILED")
sys.exit(1 if fails else 0)
