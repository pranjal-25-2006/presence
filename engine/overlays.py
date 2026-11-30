"""Reacts to what the speaker says: emoji pop-ups, picture cards and big "slam" text for numbers.
Rule-based keyword matching, rendered locally (Pillow + Windows emoji font). No AI API.

  plan_overlays(words, remap, opts) -> {"emojis": [...], "pictures": [...], "slams": [...]}
  emoji_clip(char, out)              -> transparent .mov of an emoji popping in and out
  picture_card(img, out)             -> transparent PNG: photo with rounded corners, border, shadow, tilt

With an API key, the planner can pick these moments with judgement; these rules are the free fallback.
"""
import os
import re
import subprocess
from pathlib import Path

import fmt

EMOJI_FONT = next((f for f in (os.environ.get("EMOJI_FONT"), "C:/Windows/Fonts/seguiemj.ttf",
                    "/usr/share/fonts/truetype/noto/NotoColorEmoji.ttf") if f and os.path.exists(f)),
                  "C:/Windows/Fonts/seguiemj.ttf")

# word stem -> emoji. Stems match the start of a word ("invest" matches invested/investing).
EMOJI = {
    "money": "💰", "cash": "💵", "rich": "🤑", "wealth": "💰", "profit": "📈", "grow": "📈", "growth": "📈",
    "loss": "📉", "lose": "📉", "invest": "💹", "trade": "📊", "trading": "📊", "chart": "📊", "stock": "📊",
    "bitcoin": "🪙", "crypto": "🪙", "gold": "🥇", "number": "🔢", "first": "🥇", "win": "🏆", "winner": "🏆",
    "champion": "🏆", "top": "🔝", "goal": "🎯", "target": "🎯", "focus": "🎯", "idea": "💡", "think": "🤔",
    "brain": "🧠", "smart": "🧠", "learn": "📚", "book": "📚", "read": "📖", "school": "🎓", "college": "🎓",
    "work": "💼", "job": "💼", "business": "💼", "office": "🏢", "boss": "😎", "team": "🤝", "partner": "🤝",
    "family": "👨‍👩‍👧", "friend": "🫂", "love": "❤️", "heart": "❤️", "happy": "😄", "laugh": "😂", "funny": "😂",
    "sad": "😢", "cry": "😭", "angry": "😡", "crazy": "🤯", "shock": "😱", "scared": "😨", "fear": "😨",
    "fire": "🔥", "hot": "🔥", "energy": "⚡", "power": "⚡", "fast": "⚡", "speed": "🏎️", "car": "🚗",
    "drive": "🚗", "travel": "✈️", "flight": "✈️", "world": "🌍", "home": "🏠", "house": "🏠", "city": "🏙️",
    "phone": "📱", "app": "📱", "computer": "💻", "laptop": "💻", "internet": "🌐", "video": "🎥",
    "camera": "📸", "photo": "📸", "music": "🎵", "song": "🎶", "food": "🍔", "eat": "🍽️", "coffee": "☕",
    "water": "💧", "gym": "💪", "workout": "💪", "strong": "💪", "health": "🩺", "doctor": "🩺", "sleep": "😴",
    "time": "⏰", "clock": "⏰", "morning": "🌅", "night": "🌙", "day": "📅", "week": "📅", "month": "📅",
    "year": "📅", "party": "🎉", "celebrate": "🥳", "gift": "🎁", "star": "⭐", "rocket": "🚀", "launch": "🚀",
    "start": "🚀", "new": "✨", "magic": "✨", "secret": "🤫", "warning": "⚠️", "danger": "⚠️", "mistake": "❌",
    "wrong": "❌", "never": "🚫", "stop": "🛑", "right": "✅", "correct": "✅", "yes": "✅", "check": "✅",
    "question": "❓", "why": "🤔", "how": "🤔", "eyes": "👀", "look": "👀", "watch": "👀", "listen": "👂",
    "talk": "🗣️", "speak": "🗣️", "dog": "🐶", "cat": "🐱", "baby": "👶", "king": "👑", "queen": "👑",
    "diamond": "💎", "luxury": "💎", "beach": "🏖️", "sun": "☀️", "rain": "🌧️", "plan": "🗺️", "map": "🗺️",
    "key": "🔑", "lock": "🔒", "free": "🆓", "sale": "🏷️", "price": "🏷️", "buy": "🛒", "shop": "🛍️",
    "deal": "🤝", "email": "📧", "message": "💬", "chat": "💬", "social": "📲", "followers": "👥",
    "people": "👥", "client": "🤝", "customer": "🧑‍💼", "pressure": "😤", "stress": "😩", "risk": "🎲",
    "luck": "🍀", "lucky": "🍀", "dream": "💭", "vision": "🔭", "journey": "🧭", "process": "⚙️",
    "system": "⚙️", "build": "🏗️", "create": "🎨", "design": "🎨", "write": "✍️", "sign": "✍️",
}
# concrete things worth a picture
PICTURE = {
    "car", "cars", "gold", "money", "cash", "bitcoin", "laptop", "computer", "phone", "office", "city", "beach",
    "mountain", "coffee", "food", "pizza", "burger", "gym", "dog", "cat", "house", "building", "airplane", "plane",
    "chart", "rocket", "watch", "diamond", "book", "books", "classroom", "school", "university", "hospital",
    "doctor", "restaurant", "kitchen", "farm", "factory", "ocean", "forest", "desert", "train", "bike", "boat",
    "stadium", "football", "cricket", "guitar", "piano", "camera", "trophy", "bank", "market", "shop", "dubai",
    "london", "paris", "india", "mumbai", "delhi", "tokyo", "york", "lamborghini", "ferrari", "porsche",
}
NUM_WORDS = r"^(thousand|million|billion|lakhs?|crores?|percent|%|\d+k)$"


def _norm(w):
    return re.sub(r"[^\w%$']", "", w.lower())


def _emoji_for(word):
    n = _norm(word)
    if len(n) < 3:
        return None
    for stem, e in EMOJI.items():
        if n == stem or (len(stem) >= 4 and n.startswith(stem)):
            return e
    return None


def plan_overlays(words, remap, opts=None, hook_until=2.0):
    """Moments for emojis, pictures and number slams, spaced so they never pile up."""
    o = opts or {}
    out = {"emojis": [], "pictures": [], "slams": []}
    busy = []   # output-time windows already used by an overlay

    def free(t, gap):
        return t > hook_until and all(abs(t - b) >= gap for b in busy)

    # number slams first: they carry the most information
    if o.get("slams", True):
        for k, w in enumerate(words):
            if not re.search(r"\d", w["w"]) and not re.search(NUM_WORDS, _norm(w["w"])):
                continue
            t = remap(w["s"])
            if not free(t, 2.5) or len(out["slams"]) >= 3:
                continue
            # the number plus the word it counts: "30 DAYS", "100 PERCENT", "$5 MILLION"
            text = w["w"]
            nxt = words[k + 1]["w"] if k + 1 < len(words) else ""
            if nxt and re.fullmatch(r"[A-Za-z%]{1,9}[.,!?]?", nxt):
                text = f"{text} {nxt}"
            text = re.sub(r"[^\w$%,.₹ -]", "", text).strip(" ,.").upper()[:16]
            if text:
                out["slams"].append({"t": t, "text": text})
                busy.append(t)
    if o.get("pictures", True):
        seen = set()
        for w in words:
            n = _norm(w["w"]).rstrip("s") if _norm(w["w"]) not in PICTURE else _norm(w["w"])
            if n in PICTURE and n not in seen:
                t = remap(w["s"])
                if free(t, 3.5) and len(out["pictures"]) < 2 and t > 3.0:
                    out["pictures"].append({"t": t, "query": n, "seconds": 1.9})
                    busy.append(t)
                    seen.add(n)
    if o.get("emojis", True):
        last = -10
        used = set()
        for w in words:
            e = _emoji_for(w["w"])
            if not e or e in used:      # never the same emoji twice in one clip
                continue
            t = remap(w["s"])
            if t - last >= 3.2 and free(t, 1.6) and len(out["emojis"]) < 6:
                out["emojis"].append({"t": t, "char": e, "word": w["w"]})
                busy.append(t)
                used.add(e)
                last = t
    return out


# ------------------------------------------------------------------ rendering
def emoji_clip(char, out, seconds=1.1, size=None):
    """Transparent .mov of an emoji that pops in with an overshoot, floats, then shrinks away."""
    from PIL import Image, ImageDraw, ImageFont
    size = size or fmt.sx(200) if fmt.PORTRAIT else 170
    box = int(size * 1.6)
    font = ImageFont.truetype(EMOJI_FONT, 109)   # the emoji font only has bitmaps at 109 px; scale afterwards
    glyph = Image.new("RGBA", (160, 160), (0, 0, 0, 0))
    ImageDraw.Draw(glyph).text((80, 80), char, font=font, embedded_color=True, anchor="mm")
    bb = glyph.getbbox() or (0, 0, 160, 160)
    glyph = glyph.crop(bb)
    frames = int(seconds * 30)
    tmp = Path(out).with_suffix("")
    tmp.mkdir(parents=True, exist_ok=True)
    for f in range(frames):
        t = f / 30
        if t < 0.18:
            s = 1.25 * (t / 0.18)                       # pop in
        elif t < 0.3:
            s = 1.25 - 0.25 * ((t - 0.18) / 0.12)       # settle
        elif t > seconds - 0.18:
            s = max(0.01, (seconds - t) / 0.18)         # shrink out
        else:
            s = 1.0 + 0.03 * __import__("math").sin(t * 9)
        rot = 10 * __import__("math").sin(t * 6) if 0.3 < t < seconds - 0.18 else -12 * (1 - min(1, t / 0.3))
        g = glyph.resize((max(1, int(size * s)), max(1, int(size * s * glyph.height / glyph.width))), Image.LANCZOS)
        g = g.rotate(rot, resample=Image.BICUBIC, expand=True)
        canvas = Image.new("RGBA", (box, box), (0, 0, 0, 0))
        canvas.alpha_composite(g, ((box - g.width) // 2, (box - g.height) // 2))
        canvas.save(tmp / f"f{f:03d}.png")
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-framerate", "30", "-i", str(tmp / "f%03d.png"),
                    "-c:v", "png", "-pix_fmt", "rgba", str(out)], check=True)
    return box


def picture_card(img, out, max_w=None, max_h=None, tilt=-3.0):
    """A photo as a card: rounded corners, white border, soft shadow, slight tilt. Transparent PNG."""
    from PIL import Image, ImageDraw, ImageFilter
    max_w = max_w or (int(fmt.W * 0.78) if fmt.PORTRAIT else int(fmt.W * 0.28))
    max_h = max_h or (int(fmt.H * 0.30) if fmt.PORTRAIT else int(fmt.H * 0.38))
    im = Image.open(img).convert("RGB")
    im.thumbnail((max_w, max_h), Image.LANCZOS)
    r, border = 28, 8
    w, h = im.width + 2 * border, im.height + 2 * border
    card = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    mask = Image.new("L", (w, h), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, w - 1, h - 1), r, fill=255)
    base = Image.new("RGBA", (w, h), (245, 245, 247, 255))
    inner = Image.new("L", im.size, 0)
    ImageDraw.Draw(inner).rounded_rectangle((0, 0, im.width - 1, im.height - 1), r - border, fill=255)
    base.paste(im, (border, border), inner)
    card.paste(base, (0, 0), mask)
    pad = 40
    shadow = Image.new("RGBA", (w + 2 * pad, h + 2 * pad), (0, 0, 0, 0))
    sm = Image.new("L", (w + 2 * pad, h + 2 * pad), 0)
    ImageDraw.Draw(sm).rounded_rectangle((pad, pad + 14, pad + w, pad + h + 14), r, fill=150)
    shadow.putalpha(sm.filter(ImageFilter.GaussianBlur(18)))
    shadow.alpha_composite(card, (pad, pad))
    shadow = shadow.rotate(tilt, resample=Image.BICUBIC, expand=True)
    shadow.save(out)
    return shadow.width, shadow.height
