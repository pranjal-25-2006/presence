"""Chat edits for one clip, rule-based (no AI). Understands plain instructions like
"make it faster, bigger captions, cut the first 3 seconds, change the hook to Stop doing this".
Several instructions can be joined with commas or "and".

With an ANTHROPIC_API_KEY the same job can go to Claude for free-form requests; these rules
are the free fallback and cover the common asks.
"""
import re

STYLES = {"karaoke": "karaoke", "hormozi": "hormozi", "punch": "hormozi", "boxed": "boxed", "box": "boxed",
          "minimal": "minimal", "bold": "bold_pop"}
NUM = r"(\d+(?:\.\d+)?)"
HELP = ("I can: make it faster or slower, bigger or smaller captions, switch captions to Bold, Karaoke, Punch, "
        "change the music (chill, upbeat, cinematic, hype, or no music), turn emojis, pictures or the progress bar off, "
        "Boxed or Minimal, cut the first or last N seconds, change the hook to …, remove the hook, "
        "add or remove sound effects, add or remove B-roll, make it warmer, cooler, brighter or darker, "
        "turn the name lower-third or the intro/outro brand cards on or off, punch-in zooms on or off, studio sound, "
        "a colour look (clean, warm, film, moody, punchy, black and white), remove ums and retakes, and undo.")


def _split(text):
    # phrases that contain "and" but are one instruction
    text = re.sub(r"black\s+and\s+white", "b&w", text, flags=re.I)
    text = re.sub(r"(ums?|fillers?)\s+and\s+retakes?", r"\1 retakes", text, flags=re.I)
    # keep "change the hook to X, Y" intact: split on separators only outside a hook phrase
    m = re.search(r"((?:(?:change|set|make|update|rename)\s+)?(?:the\s+)?hook\s*(?:to|:|=)\s*)(.+)$", text, re.I)
    head, hook = (text[:m.start()], text[m.start():]) if m else (text, "")
    parts = [p.strip() for p in re.split(r",|;|\band\b|\.\s", head) if p.strip()]
    return parts + ([hook.strip()] if hook else [])


def apply(clip, text, words_in_clip=None):
    """Mutates clip (a plan.json entry). Returns (replies, changed)."""
    o = clip.setdefault("options", {})
    g = o.setdefault("grade", {})
    replies, changed = [], False
    for part in _split(text):
        t = part.lower()
        before = repr(clip)
        m = re.search(r"hook\s*(?:to|:|=)\s*[\"“']?(.+?)[\"”']?$", part, re.I)
        mood = next((x for x in ("chill", "upbeat", "cinematic", "hype") if re.search(rf"\b{x}\b", t)), None)
        if not m and re.search(r"(no|remove|without|mute|off)\s*(the\s+)?(music|song)", t):
            o["music"] = "none"
            replies.append("Music off.")
        elif not m and (mood and re.search(r"music|song|beat|vibe", t) or re.search(r"(add|with|more)\s*(some\s+)?music", t)):
            o["music"] = mood or "auto"
            replies.append(f"Music: {mood or 'picked to fit the clip'}.")
        elif not m and re.search(r"(no|remove|without)\s*(the\s+)?emojis?", t):
            o["emojis"] = False
            replies.append("Emojis off.")
        elif not m and re.search(r"(add|more|with)\s*(some\s+)?emojis?", t):
            o["emojis"] = True
            replies.append("Emojis on: they pop in when key words are said.")
        elif not m and re.search(r"(no|remove|without)\s*(the\s+)?(pictures|images|photos)", t):
            o["pictures"] = False
            replies.append("Picture cards off.")
        elif not m and re.search(r"(no|remove|without)\s*(the\s+)?(progress|bar)", t):
            o["progress"] = False
            replies.append("Progress bar off.")
        elif not m and re.search(r"\b(zoom|zooms|punch.?ins?)\b", t):
            o["zoom"] = "none" if re.search(r"\b(no|remove|without|off|stop)\b", t) else "punch"
            replies.append("Punch-in zooms " + ("off." if o["zoom"] == "none" else "on: tighter frame on key lines."))
        elif not m and re.search(r"(studio sound|clean (up )?(the )?audio|remove (the )?(noise|echo)|better audio|voice clean)", t):
            o["studio_sound"] = not re.search(r"\b(no|turn off|without)\b", t)
            replies.append("Studio sound " + ("on: noise removed, voice cleaned up." if o["studio_sound"] else "off."))
        elif not m and re.search(r"\b(film|filmic|cinematic look|moody|black and white|b&w|mono(chrome)?|clean look|punchy colou?rs?|warm look)\b", t):
            look = ("mono" if re.search(r"black and white|b&w|mono", t) else "moody" if "moody" in t else
                    "film" if re.search(r"film|cinematic", t) else "punchy" if "punchy" in t else "warm" if "warm" in t else "clean")
            g["look"] = look
            replies.append(f"Colour look: {look}.")
        elif not m and re.search(r"(lower.?third|name tag|name card|my name|name and title)", t):
            b = o.setdefault("brand", {})
            b["lower_third"] = not re.search(r"\b(no|remove|hide|without|off)\b", t)
            replies.append("Name and title " + ("on." if b["lower_third"] else "off."))
        elif not m and re.search(r"\b(intro|outro|end card|brand card)", t):
            b = o.setdefault("brand", {})
            key = "intro" if "intro" in t else "outro"
            b[key] = not re.search(r"\b(no|remove|hide|without|off)\b", t)
            replies.append(f"{key.title()} card " + ("on." if b[key] else "off."))
        elif m:
            clip["hook"] = m.group(1).strip()[:60]
            replies.append(f'Hook changed to "{clip["hook"]}".')
        elif re.search(r"(no|remove|delete|without)\s+(the\s+)?hook", t):
            clip["hook"] = ""
            replies.append("Removed the hook title.")
        elif re.search(r"(first|start|beginning)", t) and re.search(NUM, t) and re.search(r"cut|trim|remove|skip|delete", t):
            o["trim_start"] = float(o.get("trim_start", 0)) + float(re.search(NUM, t).group(1))
            replies.append(f"Cut {re.search(NUM, t).group(1)}s from the start.")
        elif re.search(r"(last|end)", t) and re.search(NUM, t) and re.search(r"cut|trim|remove|delete", t):
            o["trim_end"] = float(o.get("trim_end", 0)) + float(re.search(NUM, t).group(1))
            replies.append(f"Cut {re.search(NUM, t).group(1)}s from the end.")
        elif re.search(r"\b(bigger|larger|big|large)\b.*caption|caption.*\b(bigger|larger)", t):
            o["caption_scale"] = round(min(1.6, float(o.get("caption_scale", 1.0)) * 1.2), 2)
            replies.append("Captions are bigger.")
        elif re.search(r"\b(smaller|small)\b.*caption|caption.*\bsmaller", t):
            o["caption_scale"] = round(max(0.6, float(o.get("caption_scale", 1.0)) * 0.85), 2)
            replies.append("Captions are smaller.")
        elif any(re.search(rf"\b{k}\b", t) for k in STYLES):
            k = next(k for k in STYLES if re.search(rf"\b{k}\b", t))
            clip["caption_style"] = STYLES[k]
            replies.append(f"Captions switched to {k.title()}.")
        elif re.search(r"\b(faster|quicker|tighter|snappier|fast|quick)\b", t):
            o["max_gap"] = round(max(0.12, float(o.get("max_gap", 0.45)) * 0.6), 2)
            replies.append("Tightened the cuts: shorter pauses between lines.")
        elif re.search(r"\b(slower|slow|breathe|calmer)\b", t):
            o["max_gap"] = round(min(1.2, float(o.get("max_gap", 0.45)) * 1.5), 2)
            replies.append("Loosened the cuts: more breathing room.")
        elif re.search(r"(no|remove|without|mute|off)\s*(the\s+)?(sound|sfx|effects)", t):
            clip["sfx"] = False
            replies.append("Sound effects off.")
        elif re.search(r"(add|more|with)\s*(some\s+)?(sound|sfx|effects)", t):
            clip["sfx"] = True
            replies.append("Sound effects on.")
        elif re.search(r"(no|remove|without)\s*(the\s+)?b-?roll", t):
            clip["broll"] = []
            replies.append("Removed the B-roll.")
        elif re.search(r"(add|more|with)\s*(some\s+)?b-?roll", t):
            clip["broll"] = _number_cards(clip, words_in_clip or [])
            replies.append(f"Added {len(clip['broll'])} B-roll cards." if clip["broll"]
                           else "I couldn't find a number or key fact to show as B-roll in this clip.")
        elif re.search(r"\bwarm", t):
            g["warmth"] = round(min(0.15, g.get("warmth", 0) + 0.05), 3)
            replies.append("Warmer colours.")
        elif re.search(r"\b(cool|cold|blue)", t):
            g["warmth"] = round(max(-0.15, g.get("warmth", 0) - 0.05), 3)
            replies.append("Cooler colours.")
        elif re.search(r"\bbright", t):
            g["brightness"] = round(min(0.15, g.get("brightness", 0) + 0.04), 3)
            replies.append("Brighter.")
        elif re.search(r"\bdark", t):
            g["brightness"] = round(max(-0.15, g.get("brightness", 0) - 0.04), 3)
            replies.append("Darker.")
        elif re.search(r"(more|pop|vivid).*(colou?r|saturat)|(colou?r|saturat).*(more|pop)", t):
            g["saturation"] = round(min(1.5, g.get("saturation", 1.0) * 1.15), 3)
            replies.append("More colourful.")
        elif re.search(r"\b(um+|uh+|filler|retakes?|mistakes?|repeat)", t):
            o["remove_fillers"] = True
            o["remove_retakes"] = True
            replies.append("Removing filler words and retakes.")
        else:
            replies.append(f'I didn\'t understand "{part}".')
            continue
        changed = changed or repr(clip) != before
    if not replies:
        replies.append(HELP)
    elif not changed:
        replies.append(HELP)
    return replies, changed


def _number_cards(clip, words):
    """B-roll text cards on sentences that contain a number (same rule as the built-in planner)."""
    cards = []
    for k, w in enumerate(words):
        if re.search(r"\d", w["w"]) and (not cards or w["s"] - words[0]["s"] > 3):
            text = " ".join(x["w"] for x in words[max(0, k - 1):k + 3]).upper()
            text = re.sub(r"[^\w%$·,' -]", "", text)[:28]
            cards.append({"at_word": w["i"], "seconds": 1.4, "kind": "card", "query": "", "text": text})
        if len(cards) >= 2:
            break
    return cards


if __name__ == "__main__":
    c = {"hook": "old", "caption_style": "bold_pop", "sfx": True, "broll": []}
    print(apply(c, "make it faster, bigger captions and cut the first 3 seconds, karaoke, change the hook to Stop wasting money, now"))
    print(c)
    print(apply(c, "do a backflip"))
