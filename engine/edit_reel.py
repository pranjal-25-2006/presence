"""Chat edits for footage edits (promo, launch, montage, travel), which are built from work/reel_plan.json
instead of a transcript. Rule-based and local: music, title, end card, sound effects, pace, undo.

    apply(plan, message, work) -> (replies, changed)
"""
import json
import re
from pathlib import Path

MOODS = ("chill", "upbeat", "cinematic", "hype")
HELP = ("On this kind of video I can change the music (chill, upbeat, cinematic, hype or none), the title, the end card, "
        "sound effects, transitions (dissolve, fade, flash, wipe, slide, zoom or hard cuts), or make the cuts faster.")
TRANSITIONS = ("dissolve", "fade", "flash", "wipe", "slide", "zoom")


def _split(message):
    return [p.strip() for p in re.split(r"\s*(?:,|;|\band then\b|\band\b|\n)\s*", message) if p.strip()]


def _text_after(part):
    m = re.search(r"(?:to|:|=|say|says|saying|reads?)\s*[\"“']?([^\"”']{1,40})[\"”']?\s*$", part, re.I)
    return m.group(1).strip() if m else None


def apply(plan, message, work: Path):
    replies, changed = [], False
    for part in _split(message):
        t = part.lower()
        if re.search(r"\b(no|without|remove|turn off)\b.{0,12}\btransitions?\b|\b(hard|straight|plain) cuts?\b", t):
            plan["transition"] = "cut"
            replies.append("Back to straight cuts between shots.")
            changed = True
            continue
        if re.search(r"\btransitions?\b|\b(crossfade|cross-fade|smooth(er)? cuts?)\b", t):
            name = next((n for n in TRANSITIONS if re.search(rf"\b{n}", t)), None) or "dissolve"
            plan["transition"] = name
            replies.append(f"Added {name} transitions between shots. Timing, captions and music stay where they were.")
            changed = True
            continue
        if re.search(r"\b(no|without|remove|mute|turn off)\b.{0,12}\bmusic\b", t):
            plan.pop("music", None)
            plan.get("sources", {}).pop("music", None)
            replies.append("Took the music out.")
            changed = True
            continue
        mood = next((m for m in MOODS if re.search(rf"\b{m}\b", t)), None)
        if mood and re.search(r"\b(music|track|song|beat|vibe)\b|^\s*(make it )?\w+\s*$", t):
            import musicgen
            out = work / f"music_{mood}.wav"
            if not out.exists():
                musicgen.generate(mood, 40, str(out))
            plan.setdefault("sources", {})["music"] = str(out)
            plan["music"] = {"src": "music", "under_speech": 0.9, "after_speech": 0.9}
            replies.append(f"Switched to {mood} music.")
            changed = True
            continue
        if re.search(r"\b(no|remove|without|hide)\b.{0,10}\b(title|hook)\b", t):
            if plan.pop("title", None):
                replies.append("Removed the opening title.")
                changed = True
            continue
        if re.search(r"\b(no|remove|without|hide)\b.{0,10}\b(end card|outro|cta)\b", t):
            if plan.pop("end_card", None):
                replies.append("Removed the end card.")
                changed = True
            continue
        if re.search(r"\b(title|hook|headline)\b", t):
            new = _text_after(part)
            if new:
                words = new.upper().split(" ", 1)
                old = plan.get("title") or {"start": 0, "end": 2.2}
                plan["title"] = {**old, "text": words[0], "accent": words[1] if len(words) > 1 else ""}
                replies.append(f"The title now says “{new}”.")
                changed = True
                continue
        if re.search(r"\b(end card|outro|cta|call to action|end with)\b", t):
            new = _text_after(part) or (re.search(r"end with\s*[\"“']?([^\"”']{1,40})", part, re.I) or [None, None])[1]
            if new:
                old = plan.get("end_card") or {"seconds": 1.8}
                plan["end_card"] = {**old, "text": new.upper()[:20], "accent": old.get("accent", "")}
                replies.append(f"The end card now says “{new}”.")
                changed = True
                continue
        if re.search(r"\b(no|remove|without|mute)\b.{0,12}\b(sound effects?|sfx|whoosh)", t):
            plan["sfx"] = []
            replies.append("Removed the sound effects.")
            changed = True
            continue
        if re.search(r"\b(add|with|more)\b.{0,12}\b(sound effects?|sfx|whoosh)", t):
            plan["sfx"] = "auto"
            replies.append("Added sound effects on the cuts.")
            changed = True
            continue
        if re.search(r"\b(faster|snappier|quicker|tighter|shorter|speed (it )?up)\b", t):
            for s in plan.get("shots", []):
                d = s["out"] - s["in"]
                s["out"] = round(s["in"] + max(0.45, d * 0.75), 3)
            replies.append("Tightened every shot by about a quarter.")
            changed = True
            continue
        if re.search(r"\b(slower|longer|calmer)\b", t):
            replies.append("These shots are already as long as the clips allow. Upload longer clips for a slower cut.")
            continue
        replies.append(f"I didn't get “{part}”. {HELP}")
    return replies, changed
