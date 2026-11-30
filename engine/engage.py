"""Engagement layer for the EditMate editor: caption styles, B-roll, and sound effects.

The planner (Claude, or manual_plan.py for now) decides *where* things go. This module turns
those decisions into ASS captions, B-roll clips and an ffmpeg filter graph.

Per clip, the plan may contain:
  "caption_style": one of CAPTION_STYLES
  "broll": [{"at_word": 123, "seconds": 2.0, "kind": "image", "query": "gold bars"},
            {"at_word": 160, "seconds": 1.6, "kind": "card",  "text": "30 · 100 · 365 DAYS"}]
  "sfx": true | false                      (default true: auto-placed, see place_sfx)
"""
import json
import os
import re
import shutil
import subprocess
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).parent
WORK = Path(os.environ.get("EDITMATE_WORK", ROOT / "work"))
BROLL = WORK / "broll"
SFX_DIR = Path.home() / ".claude/skills/hypoedit-media/audio/assets/sfx"  # Pixabay Content License, see CREDITS.md there
def _first(*paths):
    return next((Path(p) for p in paths if p and Path(p).exists()), Path(paths[-1]))


# Impact for captions: Windows, or msttcorefonts on the Linux video worker (see Dockerfile)
FONT = _first(os.environ.get("IMPACT_FONT"), "C:/Windows/Fonts/impact.ttf",
              "/usr/share/fonts/truetype/msttcorefonts/Impact.ttf", "/usr/share/fonts/truetype/msttcorefonts/impact.ttf")

# ------------------------------------------------------------------ caption styles
# Colours are ASS &HBBGGRR. Each style is a font look plus a way of timing words.
WHITE, BLACK = "&HF0ECEC", "&H0C0A0A"
RED, YELLOW, GREEN = "&H3345FF", "&H00D4FF", "&H5FE739"
# Presence: the user's brand accent replaces the default red everywhere (captions, slams, end cards, progress bar)
_ACC = os.environ.get("PRESENCE_ACCENT", "").lstrip("#")
if re.fullmatch(r"[0-9a-fA-F]{6}", _ACC):
    RED = f"&H{_ACC[4:6]}{_ACC[2:4]}{_ACC[0:2]}".upper()
ACCENT_FF = "0x" + (_ACC.upper() if re.fullmatch(r"[0-9a-fA-F]{6}", _ACC) else "FF4533")

CAPTION_STYLES = {
    # 2-3 words at a time, key words in red, pops in. Good default for talking heads.
    "bold_pop": dict(font="Impact", size=96, words=3, upper=True, mode="chunk", hi=RED,
                     border=1, outline=7, shadow=3, back="&H96000000", margin=430),
    # Whole phrase on screen, the word being spoken lights up yellow and grows. Very high retention.
    "karaoke": dict(font="Arial Black", size=78, words=4, upper=True, mode="karaoke", hi=YELLOW,
                    border=1, outline=6, shadow=2, back="&H96000000", margin=440),
    # One or two huge words, alternating green/yellow on key words, slight tilt. Fast, punchy.
    "hormozi": dict(font="Impact", size=132, words=2, upper=True, mode="chunk", hi=GREEN, alt=YELLOW,
                    border=1, outline=9, shadow=4, back="&H96000000", margin=520, tilt=True),
    # White text on a solid black box. Clean, readable over busy footage and B-roll.
    "boxed": dict(font="Arial Black", size=70, words=4, upper=False, mode="chunk", hi=RED,
                  border=3, outline=14, shadow=0, back="&H0C0A0A", margin=400, box=True),
    # Small lowercase captions low in frame. Calm, premium, for cinematic or vlog edits.
    "minimal": dict(font="Arial", size=58, words=5, upper=False, mode="chunk", hi=YELLOW,
                    border=1, outline=3, shadow=1, back="&H96000000", margin=260),
}


def ass_time(t):
    h, rem = divmod(max(0, t), 3600)
    m, s = divmod(rem, 60)
    return f"{int(h)}:{int(m):02d}:{s:05.2f}"


def _clean(text):
    return text.replace("{", "(").replace("}", ")").replace("\\", "/")


def chunk_words(words, size, max_gap=0.35):
    chunks, cur = [], []
    for w in words:
        if cur and (len(cur) >= size or w["s"] - cur[-1]["e"] > max_gap or cur[-1]["w"].endswith((".", "?", "!"))):
            chunks.append(cur)
            cur = []
        cur.append(w)
    if cur:
        chunks.append(cur)
    return chunks


def caption_margin(style="bold_pop"):
    """Distance from the bottom of the frame to the caption line, in output pixels."""
    import fmt
    return fmt.sy(CAPTION_STYLES.get(style, CAPTION_STYLES["bold_pop"])["margin"])


def build_ass(words, remap, hook, highlights, style="bold_pop", scale=1.0, slams=None, end_card=None, total=None, brand=None):
    """Captions, the hook title, "slam" text (big numbers that punch in when they're said),
    and the personal-brand layer: lower-third (name + title) and intro/outro brand cards."""
    import fmt
    st = CAPTION_STYLES.get(style, CAPTION_STYLES["bold_pop"])
    outline_col = BLACK if not st.get("box") else st["back"]
    primary = WHITE
    W, H = fmt.W, fmt.H
    head = f"""[Script Info]
ScriptType: v4.00+
PlayResX: {W}
PlayResY: {H}
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Cap,{st['font']},{int(st['size'] * scale)},&H00{primary[2:]},&H00{primary[2:]},&H00{outline_col[2:]},{st['back']},0,0,0,0,100,100,1,0,{st['border']},{st['outline']},{st['shadow']},2,90,90,{caption_margin(style)},1
Style: Hook,Impact,66,&H00{BLACK[2:]},&H00{BLACK[2:]},&H00{WHITE[2:]},&H00{WHITE[2:]},0,0,0,0,100,100,1,0,3,18,0,8,110,110,{fmt.sy(250)},1
Style: Slam,Impact,{int(150 * scale)},&H00{YELLOW[2:]},&H00{YELLOW[2:]},&H00{BLACK[2:]},&H96000000,0,0,0,0,100,100,2,0,1,10,6,5,40,40,0,1
Style: End,Impact,140,&H00FFFFFF,&H00FFFFFF,&H00000000,&H96000000,0,0,0,0,100,100,2,0,1,9,5,5,60,60,0,1
Style: Box,Arial,20,&H00000000,&H00000000,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1
Style: Brand,Impact,120,&H00F6F4F4,&H00F6F4F4,&H00000000,&H00000000,0,0,0,0,100,100,1,0,1,0,0,5,40,40,0,1
Style: BrandSub,Arial,{fmt.sy(54) if fmt.PORTRAIT else 46},&H00C8C8CC,&H00C8C8CC,&H00000000,&H00000000,0,0,0,0,100,100,1,0,1,0,0,5,40,40,0,1
Style: LowerName,Arial Black,{fmt.sy(54) if fmt.PORTRAIT else 44},&H00100D0D,&H00100D0D,&H0059FFE8,&H0059FFE8,0,0,0,0,100,100,0,0,3,14,0,1,0,0,0,1
Style: LowerTitle,Arial,{fmt.sy(40) if fmt.PORTRAIT else 34},&H00F6F4F4,&H00F6F4F4,&H00100D0D,&H00100D0D,0,0,0,0,100,100,0,0,3,12,0,1,0,0,0,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    ev = []
    if hook:
        # hook title: words slide up one by one
        words_h = _clean(hook.upper()).split()
        parts = []
        for k, wd in enumerate(words_h):
            d0 = 60 * k
            parts.append(f"{{\\alpha&HFF&\\t({d0},{d0 + 140},\\alpha&H00&)}}{wd}")
        ev.append(f"Dialogue: 2,{ass_time(0)},{ass_time(3.2)},Hook,,0,0,0,,{{\\fad(0,200)}}{' '.join(parts)}")
    if brand:
        ev += brand_events(brand, total or 0, style, bool(hook))
        if brand.get("outro") and total and total > 4:
            end_card = None   # the brand outro replaces the plain CTA card
    if end_card and total and total > 4:
        # call to action over the last two seconds (UGC ads)
        acc = f"\\N{{\\c{RED}&\\fs90}}{_clean(end_card['accent'])}" if end_card.get("accent") else ""
        ev.append(f"Dialogue: 4,{ass_time(total - 2.2)},{ass_time(total)},End,,0,0,0,,"
                  f"{{\\pos({W // 2},{int(H * 0.42)})\\fad(120,0)\\fscx70\\fscy70\\t(0,180,\\fscx100\\fscy100)}}"
                  f"{_clean(end_card['text'])}{acc}")
    for s in slams or []:
        # punches in oversized and tilted, settles, glows red, then fades
        t0 = s["t"]
        ev.append(f"Dialogue: 3,{ass_time(t0)},{ass_time(t0 + 0.95)},Slam,,0,0,0,,"
                  f"{{\\pos({W // 2},{int(H * (0.36 if fmt.PORTRAIT else 0.3))})\\fad(0,180)\\3c{RED}&\\blur2"
                  f"\\fscx170\\fscy170\\frz-9\\t(0,130,\\fscx100\\fscy100\\frz0)\\t(130,260,\\fscx108\\fscy108)\\t(260,360,\\fscx100\\fscy100)}}"
                  f"{_clean(s['text'])}")
    chunks = chunk_words(words, st["words"])
    alt_toggle = False
    for n, ch in enumerate(chunks):
        start = remap(ch[0]["s"])
        nxt = remap(chunks[n + 1][0]["s"]) if n + 1 < len(chunks) else remap(ch[-1]["e"]) + 0.25
        end = min(nxt, start + 2.5)
        text_of = lambda w: _clean(w["w"].upper() if st["upper"] else w["w"])
        if st["mode"] == "karaoke":
            # one event per spoken word: whole phrase visible, current word coloured and enlarged
            for k, w in enumerate(ch):
                ws = remap(w["s"])
                we = remap(ch[k + 1]["s"]) if k + 1 < len(ch) else end
                parts = []
                for j, x in enumerate(ch):
                    t = text_of(x)
                    parts.append(f"{{\\c{st['hi']}&\\fscx112\\fscy112}}{t}{{\\c{WHITE}&\\fscx100\\fscy100}}" if j == k else t)
                ev.append(f"Dialogue: 0,{ass_time(ws)},{ass_time(max(we, ws + 0.05))},Cap,,0,0,0,,{' '.join(parts)}")
            continue
        parts = []
        for w in ch:
            t = text_of(w)
            if w["i"] in highlights:
                col = st["hi"]
                if st.get("alt"):
                    col = st["alt"] if alt_toggle else st["hi"]
                    alt_toggle = not alt_toggle
                parts.append(f"{{\\c{col}&}}{t}{{\\c{WHITE}&}}")
            else:
                parts.append(t)
        tilt = f"\\frz{(-3 if n % 2 else 3)}" if st.get("tilt") else ""
        pop = f"{{\\fscx84\\fscy84{tilt}\\t(0,90,\\fscx100\\fscy100)}}"
        ev.append(f"Dialogue: 0,{ass_time(start)},{ass_time(end)},Cap,,0,0,0,,{pop}{' '.join(parts)}")
    return head + "\n".join(ev) + "\n"


# ------------------------------------------------------------------ personal brand layer
def ass_colour(hex_colour, default="&H59FFE8"):
    """#RRGGBB -> ASS &HBBGGRR."""
    m = re.fullmatch(r"#?([0-9a-fA-F]{2})([0-9a-fA-F]{2})([0-9a-fA-F]{2})", (hex_colour or "").strip())
    if not m:
        return default
    r, g, b = m.groups()
    return f"&H{b}{g}{r}".upper()


def _is_dark(hex_colour):
    m = re.fullmatch(r"#?([0-9a-fA-F]{2})([0-9a-fA-F]{2})([0-9a-fA-F]{2})", (hex_colour or "").strip())
    if not m:
        return True
    r, g, b = (int(x, 16) for x in m.groups())
    return (0.2126 * r + 0.7152 * g + 0.0722 * b) < 140


def brand_events(brand, total, style="bold_pop", has_hook=False):
    """ASS events for the lower-third and the intro/outro brand cards.

    brand: {"name", "title", "handle", "cta", "accent": "#RRGGBB", "background": "#RRGGBB",
            "lower_third": bool, "intro": bool, "outro": bool}
    Drawn in the subtitle layer, so it works at every aspect ratio and costs no extra render pass.
    """
    import fmt
    W, H = fmt.W, fmt.H
    acc = ass_colour(brand.get("accent"))
    bg = ass_colour(brand.get("background"), "&H100D0D")
    on_acc = "&H100D0D" if not _is_dark(brand.get("accent")) else "&HF6F4F4"
    name = _clean((brand.get("name") or "").strip())
    title = _clean((brand.get("title") or "").strip())
    handle = _clean((brand.get("handle") or "").strip())
    cta = _clean((brand.get("cta") or "").strip())
    ev = []

    def box(colour, t0, t1, fade):
        return (f"Dialogue: 6,{ass_time(t0)},{ass_time(t1)},Box,,0,0,0,,"
                f"{{\\an7\\pos(0,0)\\p1\\bord0\\shad0\\1c{colour}&{fade}}}m 0 0 l {W} 0 l {W} {H} l 0 {H}{{\\p0}}")

    big = 120 if fmt.PORTRAIT else 104
    cy = int(H * 0.42)
    intro_end = 0.0
    if brand.get("intro") and name and total > 6:
        intro_end = 1.1
        ev.append(box(bg, 0, intro_end, "\\fad(0,180)"))
        ev.append(f"Dialogue: 7,{ass_time(0)},{ass_time(intro_end)},Brand,,0,0,0,,"
                  f"{{\\an5\\pos({W // 2},{cy})\\fs{big}\\fad(0,180)\\fscx90\\fscy90\\t(0,300,\\fscx100\\fscy100)}}{name.upper()}")
        if title:
            ev.append(f"Dialogue: 7,{ass_time(0)},{ass_time(intro_end)},BrandSub,,0,0,0,,"
                      f"{{\\an5\\pos({W // 2},{cy + fmt.sy(110)})\\fad(0,180)\\1c{acc}&}}{title}")
    if brand.get("lower_third") and name and total > 3:
        t0 = max(intro_end + 0.2, 3.4 if has_hook else 0.6)
        t1 = min(total - (2.4 if brand.get("outro") else 0.5), t0 + 4.2)
        if t1 - t0 > 1.5:
            x = fmt.sx(64) if fmt.PORTRAIT else fmt.sx(48)
            y = H - caption_margin(style) - fmt.sy(250)
            ev.append(f"Dialogue: 5,{ass_time(t0)},{ass_time(t1)},LowerName,,0,0,0,,"
                      f"{{\\an1\\move({x - fmt.sx(60)},{y},{x},{y},0,220)\\fad(0,220)\\1c{on_acc}&\\3c{acc}&\\4c{acc}&}}{name}")
            if title:
                y2 = y + fmt.sy(70)
                ev.append(f"Dialogue: 5,{ass_time(t0)},{ass_time(t1)},LowerTitle,,0,0,0,,"
                          f"{{\\an1\\move({x - fmt.sx(60)},{y2},{x},{y2},60,280)\\fad(0,220)}}{title}")
    if brand.get("watermark") and total > 0:
        # free plan: small corner mark for the whole clip
        ev.append(f"Dialogue: 8,{ass_time(0)},{ass_time(total)},BrandSub,,0,0,0,,"
                  f"{{\\an9\\pos({W - fmt.sx(40)},{fmt.sy(60)})\\fs{fmt.sy(34) if fmt.PORTRAIT else 28}\\alpha&H60&}}made with presence")
    if brand.get("outro") and name and total > 4:
        t0 = total - 2.2
        ev.append(box(bg, t0, total, "\\fad(200,0)"))
        ev.append(f"Dialogue: 7,{ass_time(t0)},{ass_time(total)},Brand,,0,0,0,,"
                  f"{{\\an5\\pos({W // 2},{cy})\\fs{big}\\fad(200,0)}}{name.upper()}")
        sub = " · ".join(x for x in [title, handle] if x)
        if sub:
            ev.append(f"Dialogue: 7,{ass_time(t0)},{ass_time(total)},BrandSub,,0,0,0,,"
                      f"{{\\an5\\pos({W // 2},{cy + fmt.sy(110)})\\fad(200,0)}}{sub}")
        if cta:
            ev.append(f"Dialogue: 7,{ass_time(t0 + 0.25)},{ass_time(total)},LowerName,,0,0,0,,"
                      f"{{\\an5\\pos({W // 2},{cy + fmt.sy(260)})\\fad(150,0)\\1c{on_acc}&\\3c{acc}&\\4c{acc}&}}{cta}")
    return ev


# ------------------------------------------------------------------ B-roll
OK_LICENSES = re.compile(r"^(cc0|public domain|pd|cc by( |-)?\d|cc by-sa( |-)?\d)", re.I)


def fetch_image(query):
    """Find a freely licensed image on Wikimedia Commons. Returns (path, credit) or (None, None).
    Product version: swap for Pexels/Pixabay APIs (needs keys) with the same interface."""
    BROLL.mkdir(parents=True, exist_ok=True)
    slug = re.sub(r"[^a-z0-9]+", "-", query.lower()).strip("-")
    cached = list(BROLL.glob(f"img-{slug}.*"))
    if cached:
        meta = BROLL / f"img-{slug}.json"
        return cached[0], json.loads(meta.read_text())["credit"] if meta.exists() else query
    url = ("https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrlimit=10"
           "&prop=imageinfo&iiprop=url|extmetadata|mime&iiurlwidth=1600&format=json&gsrsearch="
           + urllib.parse.quote(query + " filetype:bitmap"))
    req = urllib.request.Request(url, headers={"User-Agent": "EditMatePOC/0.1 (local prototype)"})
    try:
        pages = json.load(urllib.request.urlopen(req, timeout=20)).get("query", {}).get("pages", {})
    except Exception as err:
        print("  image search failed:", err)
        return None, None
    for p in sorted(pages.values(), key=lambda p: p.get("index", 99)):
        info = (p.get("imageinfo") or [{}])[0]
        md = info.get("extmetadata", {})
        lic = md.get("LicenseShortName", {}).get("value", "")
        if info.get("mime") not in ("image/jpeg", "image/png") or not OK_LICENSES.match(lic):
            continue
        if info.get("thumbwidth", 0) < 800:
            continue
        ext = ".png" if info["mime"] == "image/png" else ".jpg"
        dest = BROLL / f"img-{slug}{ext}"
        try:
            r = urllib.request.Request(info["thumburl"], headers={"User-Agent": "EditMatePOC/0.1"})
            dest.write_bytes(urllib.request.urlopen(r, timeout=30).read())
        except Exception:
            continue
        artist = re.sub("<[^>]+>", "", md.get("Artist", {}).get("value", "unknown"))[:80]
        credit = f"{p['title']} by {artist}, {lic}, via Wikimedia Commons"
        (BROLL / f"img-{slug}.json").write_text(json.dumps({"credit": credit}))
        return dest, credit
    return None, None


def _font_copy():
    BROLL.mkdir(parents=True, exist_ok=True)
    f = BROLL / "impact.ttf"
    if not f.exists() and FONT.exists():
        shutil.copy(FONT, f)
    return f.name


def make_image_clip(img, seconds, out):
    """Full-screen cutaway: blurred cover background, the image fitted on top, slow push-in."""
    import fmt
    W, H = fmt.W, fmt.H
    fr = int(seconds * 30)
    fc = (f"[0]scale={W}:{H}:force_original_aspect_ratio=increase,crop={W}:{H},boxblur=24:2,eq=brightness=-0.18[bg];"
          f"[0]scale={int(W * 0.93)}:{int(H * 0.78)}:force_original_aspect_ratio=decrease[fg];"
          f"[bg][fg]overlay=(W-w)/2:(H-h)/2-{fmt.sy(80)},scale={W * 2}:{H * 2},"
          f"zoompan=z='1+0.08*on/{fr}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s={W}x{H}:fps=30,format=yuv420p")
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-loop", "1", "-t", f"{seconds:.2f}", "-i", str(img),
                    "-filter_complex", fc, "-frames:v", str(fr), "-an", "-c:v", "libx264", "-preset", "veryfast",
                    "-crf", "20", str(out)], check=True, cwd=BROLL)


def make_card_clip(text, seconds, out, accent=None):
    accent = accent or ACCENT_FF
    """Full-screen kinetic text card for numbers and key ideas. Needs no stock media."""
    import fmt
    W, H = fmt.W, fmt.H
    font = _font_copy()
    (BROLL / "card.txt").write_text(text.upper(), encoding="utf-8")
    fr = int(seconds * 30)
    vf = (f"drawbox=x={W // 12}:y={H // 2 + fmt.sy(170)}:w={W - W // 6}:h=14:color={accent}:t=fill,"
          f"drawtext=fontfile={font}:textfile=card.txt:fontsize=128:fontcolor=0xECECF0:line_spacing=12:"
          "x=(w-text_w)/2:y=(h-text_h)/2-60:alpha='min(1,t*6)',"
          f"scale={W * 2}:{H * 2},"
          f"zoompan=z='1.06-0.06*on/{fr}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s={W}x{H}:fps=30,format=yuv420p")
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", f"color=c=0x0B0B0E:s={W}x{H}:d={seconds:.2f}:r=30",
                    "-vf", vf, "-frames:v", str(fr), "-an", "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", str(out)],
                   check=True, cwd=BROLL)


def prepare_broll(clip, n, words_by_i, remap):
    """Returns [{path, t, seconds, credit}] in output time. Image search falls back to a text card."""
    items = []
    for k, b in enumerate(clip.get("broll", [])):
        w = words_by_i.get(b["at_word"])
        if not w:
            continue
        secs = float(b.get("seconds", 1.8))
        out = BROLL / f"clip{n:02d}_b{k}.mp4"
        credit = None
        if b.get("kind") == "image":
            img, credit = fetch_image(b["query"])
            if img:
                make_image_clip(img, secs, out)
            else:
                make_card_clip(b.get("text") or b["query"], secs, out)
        else:
            make_card_clip(b["text"], secs, out)
        items.append({"path": out, "t": remap(w["s"]), "seconds": secs, "credit": credit})
    return items


# ------------------------------------------------------------------ sound effects
def sfx(name):
    p = SFX_DIR / f"{name}.mp3"
    return p if p.exists() else None


def place_sfx(clip, broll_items, highlights_out_times):
    """Auto sound design: impact under the hook, whoosh into every B-roll, soft pop on a few key words.
    Kept sparse on purpose: at most one pop every 4 seconds, never over a whoosh."""
    if clip.get("sfx", True) is False:
        return []
    cues = []
    if sfx("impact-bass-1"):
        cues.append((sfx("impact-bass-1"), 0.0, 0.35))
    taken = []
    for b in broll_items:
        if sfx("whoosh-short"):
            t = max(0, b["t"] - 0.18)
            cues.append((sfx("whoosh-short"), t, 0.45))
            taken.append(t)
    last = -10
    for t in sorted(highlights_out_times):
        if t - last >= 4 and all(abs(t - x) > 1 for x in taken) and t > 3.4 and sfx("pop"):
            cues.append((sfx("pop"), t, 0.25))
            last = t
    return cues


# ------------------------------------------------------------------ ffmpeg graph
# Named colour looks (Presence). Each is a starting grade; warmth/brightness/saturation tweaks add on top.
LOOKS = {
    "clean": {"contrast": 1.04, "saturation": 1.05},
    "warm": {"contrast": 1.05, "saturation": 1.08, "warmth": 0.05},
    "film": {"contrast": 1.06, "saturation": 0.9, "split": "film"},
    "moody": {"contrast": 1.12, "saturation": 0.85, "brightness": -0.03, "vignette": True},
    "punchy": {"contrast": 1.12, "saturation": 1.25},
    "mono": {"contrast": 1.1, "saturation": 0.0},
}


def grade_filter(g):
    """Colour adjustments as an ffmpeg filter chain, from a dict like
    {"look": "film", "contrast": 1.08, "saturation": 1.15, "brightness": 0.02, "warmth": 0.05}. Empty string if nothing to do."""
    if not g:
        return ""
    look = LOOKS.get(g.get("look") or "", {})
    if look:
        merged = dict(look)
        for k, v in g.items():
            if k in ("contrast", "saturation") and v not in (None, 1.0):
                merged[k] = round(merged.get(k, 1.0) * v, 3)
            elif k in ("brightness", "warmth") and v:
                merged[k] = round(merged.get(k, 0.0) + v, 3)
        g = merged
    parts = []
    c, s, b = g.get("contrast", 1.0), g.get("saturation", 1.0), g.get("brightness", 0.0)
    if (c, s, b) != (1.0, 1.0, 0.0):
        parts.append(f"eq=contrast={c:.3f}:saturation={s:.3f}:brightness={b:.3f}")
    w = g.get("warmth", 0.0)
    if abs(w) > 0.005:   # positive = warmer (more red, less blue)
        parts.append(f"colorbalance=rm={w:.3f}:gm=0:bm={-w:.3f}:rh={w / 2:.3f}:bh={-w / 2:.3f}")
    if g.get("split") == "film":   # teal shadows, warm highlights, soft blacks
        parts.append("colorbalance=rs=-0.05:bs=0.06:rh=0.06:bh=-0.05,curves=all='0/0.04 0.5/0.5 1/0.96'")
    if g.get("vignette"):
        parts.append("vignette=PI/5")
    return ",".join(parts)


def zoom_filter(punches, fps, amount=0.14):
    """Punch-in zooms: hard cut to a tighter frame on key lines, back out after.
    punches: [(t0, t1)] in output seconds. Uses zoompan (fixed output size, per-frame zoom)."""
    import fmt
    if not punches:
        return ""
    on = "+".join(f"between(in/{fps:.4f},{a:.2f},{b:.2f})" for a, b in punches[:10])
    z = f"1+{amount}*min(1,{on})"
    return (f"zoompan=z='{z}':x='iw/2-(iw/zoom/2)':y='(ih-ih/zoom)*0.42':d=1:s={fmt.W}x{fmt.H}:fps={fps:.4f}")


STUDIO_SOUND = ("highpass=f=75,afftdn=nf=-25:nr=10,"
                "acompressor=threshold=0.1:ratio=3:attack=5:release=80:makeup=1.6,"
                "equalizer=f=3500:t=q:w=1.2:g=2,deesser")


def ffmpeg_args(src, start, end, sel, crop, ass_name, broll_items, cues, out, grade=None,
                pops=None, music=None, duration=None, progress=True, punches=None, fps=30.0, studio_sound=False):
    """One ffmpeg call for a clip:
    cut pauses -> frame to the output aspect -> full-screen B-roll -> picture cards / emoji pops ->
    colour grade -> captions + slams -> progress bar. Audio: voice levelled, music ducked under it, SFX on top.

    pops:  [{"path", "t", "seconds", "x", "y", "kind": "emoji"|"picture"}]  transparent overlays
    music: {"path", "volume", "loop": bool} background track (ducked whenever someone speaks)
    """
    import fmt
    W, H = fmt.W, fmt.H
    pops = pops or []
    args = ["ffmpeg", "-y", "-v", "error", "-ss", f"{max(0, start - 1):.3f}", "-to", f"{end + 1:.3f}", "-copyts", "-i", str(src)]
    for b in broll_items:
        args += ["-i", str(b["path"])]
    for p in pops:
        args += (["-loop", "1", "-t", f"{p['seconds']:.2f}"] if p["kind"] == "picture" else []) + ["-i", str(p["path"])]
    for path, _, _ in cues:
        args += ["-i", str(path)]
    if music:
        args += (["-stream_loop", "-1"] if music.get("loop") else []) + ["-i", str(music["path"])]
    i_pop = 1 + len(broll_items)
    i_sfx = i_pop + len(pops)
    i_mus = i_sfx + len(cues)

    if crop.startswith("fill:"):
        # letterboxed source on a tall frame: real picture enlarged over a blurred copy of itself
        aw, ah, ax, ay = map(int, crop[5:].split(":"))
        cw = min(aw, round(ah * 1080 / 1050 / 2) * 2)
        fc = [f"[0:v]select='{sel}',setpts=N/FRAME_RATE/TB,crop={aw}:{ah}:{ax}:{ay},split[p][q]",
              f"[q]scale=272:204,crop=114:204,scale={W}:{H},boxblur=14:2,eq=brightness=-0.24:saturation=0.85[bg]",
              f"[p]crop={cw}:{ah}:{(aw - cw) // 2}:0,scale=1080:1050:flags=lanczos,eq=contrast=1.06:saturation=1.1[fg]",
              f"[bg][fg]overlay=0:{(H - 1050) // 2}[v0]"]
    else:
        fc = [f"[0:v]select='{sel}',setpts=N/FRAME_RATE/TB,{crop},scale={W}:{H}:flags=lanczos[v0]"]
    last = "v0"
    zf = zoom_filter(punches or [], fps)
    if zf:
        fc.append(f"[v0]{zf}[vz]")
        last = "vz"
    for k, b in enumerate(broll_items):
        i = 1 + k
        t0, t1 = b["t"], b["t"] + b["seconds"]
        fc.append(f"[{i}:v]setpts=PTS-STARTPTS+{t0:.3f}/TB,fade=in:st={t0:.3f}:d=0.12:alpha=1,format=yuva420p[b{k}]")
        fc.append(f"[{last}][b{k}]overlay=eof_action=pass:enable='between(t,{t0:.3f},{t1:.3f})'[v{k + 1}]")
        last = f"v{k + 1}"
    for k, p in enumerate(pops):
        i = i_pop + k
        t0, t1 = p["t"], p["t"] + p["seconds"]
        if p["kind"] == "picture":
            # slides in from the right with an ease-out, fades away at the end
            fc.append(f"[{i}:v]format=rgba,fade=in:st=0:d=0.15:alpha=1,fade=out:st={p['seconds'] - 0.2:.2f}:d=0.2:alpha=1,"
                      f"setpts=PTS-STARTPTS+{t0:.3f}/TB[p{k}]")
            x = f"'{p['x']}+{W}*pow(max(0,1-(t-{t0:.3f})/0.28),3)'"
        else:
            fc.append(f"[{i}:v]format=rgba,setpts=PTS-STARTPTS+{t0:.3f}/TB[p{k}]")
            x = str(p["x"])
        fc.append(f"[{last}][p{k}]overlay=x={x}:y={p['y']}:eof_action=pass:enable='between(t,{t0:.3f},{t1:.3f})'[w{k}]")
        last = f"w{k}"
    gf = grade_filter(grade)
    fc.append(f"[{last}]{gf + ',' if gf else ''}subtitles={ass_name}[vs]")
    last = "vs"
    if progress and duration:
        # thin progress bar along the top edge
        fc.append(f"color=c={ACCENT_FF}:s={W}x{max(6, fmt.sy(8))}:r=30:d={duration:.3f}[pb]")
        fc.append(f"[{last}][pb]overlay=x='-W+W*t/{duration:.3f}':y=0:shortest=1[vout]")
    else:
        fc.append(f"[{last}]null[vout]")

    voice_fx = STUDIO_SOUND + "," if studio_sound else ""   # noise removal, warmth, presence, de-ess
    fc.append(f"[0:a]aselect='{sel}',asetpts=N/SR/TB,{voice_fx}loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[voice]")
    mix = []
    if music:
        # music sits low and ducks further whenever the voice is present
        fc.append("[voice]asplit=2[vmix][vkey]")
        fc.append(f"[{i_mus}:a]aresample=48000,aformat=channel_layouts=stereo,volume={music.get('volume', 0.22)}[mraw]")
        fc.append("[mraw][vkey]sidechaincompress=threshold=0.02:ratio=9:attack=20:release=400[mduck]")
        mix += ["[vmix]", "[mduck]"]
    else:
        mix.append("[voice]")
    for k, (_, t, vol) in enumerate(cues):
        i = i_sfx + k
        fc.append(f"[{i}:a]aresample=48000,volume={vol},adelay={int(t * 1000)}:all=1[s{k}]")
        mix.append(f"[s{k}]")
    if len(mix) > 1:
        fc.append(f"{''.join(mix)}amix=inputs={len(mix)}:duration=first:normalize=0,alimiter=limit=0.95[aout]")
    else:
        fc.append("[voice]anull[aout]")
    args += ["-filter_complex", ";".join(fc), "-map", "[vout]", "-map", "[aout]"]
    if duration:
        args += ["-t", f"{duration:.3f}"]
    args += ["-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p",
             "-c:a", "aac", "-b:a", "160k", "-movflags", "+faststart", str(out)]
    return args
