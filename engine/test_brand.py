"""Tests for the Presence additions to the engine: brand layer (lower-third, intro/outro, watermark),
brand chat edits, and the per-aspect render helper's contract. No video or AI needed.

    python -m pytest engine/test_brand.py      (or)      python engine/test_brand.py
"""
import importlib
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))

BRAND = {"name": "Asha Rao", "title": "Founder, Loopwork", "handle": "@asharao", "cta": "Follow for more",
         "accent": "#E8FF59", "background": "#0D0D10", "lower_third": True, "intro": True, "outro": True}
WORDS = [{"i": i, "w": w, "s": i * 0.4, "e": i * 0.4 + 0.35} for i, w in enumerate(
    "most founders hire too fast and I did too so now every role starts with a scorecard that takes an hour".split())]


def build(aspect, brand=BRAND, total=20.0, hook="Hire slow"):
    os.environ["EDITMATE_ASPECT"] = aspect
    import fmt
    importlib.reload(fmt)
    import engage
    importlib.reload(engage)
    return engage.build_ass(WORDS, lambda t: t, hook, set(), "karaoke", total=total, brand=brand), fmt


def test_brand_layer_every_aspect():
    for aspect in ("4:5", "1:1", "9:16", "16:9"):
        ass, fmt = build(aspect)
        assert f"PlayResX: {fmt.W}" in ass and f"PlayResY: {fmt.H}" in ass
        assert "LowerName" in ass and "Asha Rao" in ass, aspect
        assert "Founder, Loopwork" in ass
        assert ass.count(",Box,") == 2, "intro + outro cards"      # two full-frame boxes
        assert "ASHA RAO" in ass                                    # brand card name
        assert "Follow for more" in ass and "@asharao" in ass
        assert f"l {fmt.W} {fmt.H}" in ass                          # box covers the whole frame


def test_lower_third_waits_for_hook_and_intro():
    ass, _ = build("4:5")
    line = next(x for x in ass.splitlines() if ",LowerName," in x and "move" in x)
    start = line.split(",")[1]
    assert start >= "0:00:03.40", start                             # after the hook title


def test_toggles_off():
    b = dict(BRAND, lower_third=False, intro=False, outro=False)
    ass, _ = build("9:16", brand=b)
    assert ",Box," not in ass and "LowerName" not in ass.split("[Events]")[1]


def test_short_clip_skips_cards():
    ass, _ = build("9:16", total=3.0)
    assert ",Box," not in ass                                       # too short for intro/outro


def test_watermark_free_plan():
    ass, _ = build("4:5", brand=dict(BRAND, watermark=True))
    assert "made with presence" in ass


def test_colour_conversion():
    import engage
    assert engage.ass_colour("#E8FF59") == "&H59FFE8"
    assert engage.ass_colour("nonsense", "&H000000") == "&H000000"


def test_chat_edits_for_brand():
    import tweak
    c = {"hook": "x", "options": {}}
    replies, changed = tweak.apply(c, "hide the lower third and remove the outro")
    assert changed and c["options"]["brand"] == {"lower_third": False, "outro": False}, replies
    replies, changed = tweak.apply(c, "add an intro card")
    assert c["options"]["brand"]["intro"] is True


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_"):
            fn()
            print("ok", name)
