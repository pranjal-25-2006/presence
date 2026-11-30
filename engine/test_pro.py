"""Tests for the pro editing features: colour looks, punch-in zooms, studio sound, brand accent, chat commands.

    python engine/test_pro.py
"""
import importlib
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
os.environ["EDITMATE_ASPECT"] = "9:16"


def test_looks():
    import engage
    assert engage.grade_filter({}) == ""
    assert "vignette" in engage.grade_filter({"look": "moody"})
    assert "saturation=0.000" in engage.grade_filter({"look": "mono"})
    film = engage.grade_filter({"look": "film", "warmth": 0.05})
    assert "curves" in film and "rm=0.050" in film


def test_zoom_filter():
    import engage
    assert engage.zoom_filter([], 30) == ""
    z = engage.zoom_filter([(1.0, 3.2), (8.0, 10.2)], 24.0)
    assert z.startswith("zoompan=") and "between(in/24.0000,1.00,3.20)" in z and "s=1080x1920" in z


def test_punch_moments_spacing():
    import pipeline
    words = [{"i": i, "w": "word.", "s": i * 0.5, "e": i * 0.5 + 0.4} for i in range(80)]
    p = pipeline.punch_moments(words, lambda t: t, {5, 9, 20, 22, 40, 60}, 40.0)
    assert p, "expected punches"
    for (a1, b1), (a2, _) in zip(p, p[1:]):
        assert a2 - b1 >= 1.2, (a1, b1, a2)
    assert pipeline.punch_moments(words, lambda t: t, set(), 40.0, "none") == []


def test_studio_sound_in_graph():
    import engage
    args = engage.ffmpeg_args("in.mp4", 0, 10, "between(t,0,10)", "crop=100:100:0:0", "c.ass", [], [], "out.mp4",
                              duration=10, studio_sound=True, punches=[(1, 3)], fps=30)
    graph = args[args.index("-filter_complex") + 1]
    assert "afftdn" in graph and "zoompan" in graph


def test_brand_accent():
    os.environ["PRESENCE_ACCENT"] = "#E8FF59"
    import engage
    importlib.reload(engage)
    assert engage.RED == "&H59FFE8" and engage.ACCENT_FF == "0xE8FF59"
    assert engage.CAPTION_STYLES["bold_pop"]["hi"] == "&H59FFE8"
    os.environ.pop("PRESENCE_ACCENT")
    importlib.reload(engage)


def test_chat_commands():
    import tweak
    c = {"hook": "x", "options": {}}
    replies, changed = tweak.apply(c, "add punch-in zooms, clean up the audio, black and white")
    o = c["options"]
    assert changed and o["zoom"] == "punch" and o["studio_sound"] is True and o["grade"]["look"] == "mono", replies
    tweak.apply(c, "no zooms")
    assert c["options"]["zoom"] == "none"


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_"):
            fn()
            print("ok", name)
