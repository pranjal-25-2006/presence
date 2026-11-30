"""Edit recipes that are built from footage + details rather than from speech:
promo / product ad, launch video, montage, travel diary.

Each recipe turns the user's clips (and optional music) into a reel.py plan, which reel.py renders.
Everything here is rules and local analysis: scene detection for shots, beat detection for cut
timing, simple scoring for which moments to use. No AI API.

    python recipes.py promo   <out_dir> <details.json> clip1.mp4 [clip2.mp4 ...] [--music song.mp3]
    python recipes.py montage <out_dir> <details.json> clip1.mp4 [...] [--music song.mp3]
"""
import json
import re
import subprocess
import sys
from pathlib import Path

import beats


def duration(path):
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
                       capture_output=True, text=True)
    try:
        return float(r.stdout.strip())
    except ValueError:
        return 0.0


def has_audio(path):
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "a", "-show_entries", "stream=index",
                        "-of", "csv=p=0", str(path)], capture_output=True, text=True)
    return bool(r.stdout.strip())


def scenes(path, threshold=0.3):
    """Shot boundaries inside a clip (seconds), measured inside the real picture."""
    from reel import picture_area
    crop = ""
    try:
        w, h, x, y = picture_area(path)
        crop = f"crop={w}:{h}:{x}:{y},"
    except Exception:
        pass
    r = subprocess.run(["ffmpeg", "-v", "info", "-i", str(path), "-vf",
                        f"{crop}scale=320:-2,select='gt(scene,{threshold})',showinfo", "-an", "-f", "null", "-"],
                       capture_output=True, text=True, errors="replace")
    cuts = [float(t) for t in re.findall(r"pts_time:([\d.]+)", r.stderr)]
    d = duration(path)
    edges = [0.0] + [c for c in cuts if 0.3 < c < d - 0.3] + [d]
    return [(a, b) for a, b in zip(edges, edges[1:]) if b - a >= 0.4]


def shot_pool(clips):
    """Every usable shot from every clip, interleaved so the montage moves between clips."""
    per = []
    for k, c in enumerate(clips):
        per.append([(k, a, b) for a, b in scenes(c)])
    pool, i = [], 0
    while any(per):
        lst = per[i % len(per)]
        if lst:
            pool.append(lst.pop(0))
        i += 1
    return pool


def take(pool, length, used):
    """Next shot long enough for `length` seconds; uses the middle of the shot (least shaky)."""
    for idx, (k, a, b) in enumerate(pool):
        if idx in used or b - a < length:
            continue
        used.add(idx)
        mid = (a + b) / 2
        return k, max(a, mid - length / 2), max(a, mid - length / 2) + length
    # nothing long enough left: reuse the longest shot from the start
    k, a, b = max(pool, key=lambda s: s[2] - s[1])
    return k, a, min(b, a + length)


def _sources(clips, music):
    src = {f"c{k}": str(Path(c).resolve()) for k, c in enumerate(clips)}
    if music:
        src["music"] = str(Path(music).resolve())
    return src


def _music(clips, music):
    """Music bed: the user's track, else the first clip that has sound (kept low)."""
    if music:
        return {"src": "music", "under_speech": 0.9, "after_speech": 0.9}, music
    for k, c in enumerate(clips):
        if has_audio(c):
            return {"src": f"c{k}", "under_speech": 0.6, "after_speech": 0.6}, c
    return None, None


def promo(clips, details, music=None, launch=False):
    """Hook title over the best opening shot, one shot per selling point with the point on screen,
    a quick montage, then the call to action on an end card. Cuts follow the music's beat."""
    name = (details.get("name") or "").strip()
    offer = (details.get("offer") or "").strip()
    points = [p.strip() for p in details.get("points", []) if p and p.strip()][:3]
    cta = (details.get("cta") or ("Coming soon" if launch else "Shop now")).strip()
    handle = (details.get("handle") or "").strip()
    pool = shot_pool(clips)
    if not pool:
        raise ValueError("No usable shots found in the uploaded clips.")
    mus, mpath = _music(clips, music)
    a = beats.analyze(mpath) if mpath else {"bpm": None}
    beat = 60 / a["bpm"] if a.get("bpm") else 0.5
    while beat < 0.45:
        beat *= 2          # very fast tempo: cut on every other beat
    bar = beat * 4

    shots, chunks, used, t = [], [], set(), 0.0
    # 1) opening: title, longest hold
    k, s, e = take(pool, round(bar * 0.75, 2) if bar < 4 else 2.4, used)
    shots.append({"src": f"c{k}", "in": s, "out": e, "zoom": [1.0, 1.08], "track_face": False})
    t += e - s
    # 2) one shot per selling point, text on screen for the whole shot
    for p in points:
        k, s, e = take(pool, max(1.6, min(2.4, beat * 4)), used)
        shots.append({"src": f"c{k}", "in": s, "out": e, "zoom": [1.04, 1.12], "flash": True, "track_face": False})
        words = p.upper().split()
        chunks.append({"text": " ".join(words[:6]), "start": t + 0.1, "end": t + (e - s) - 0.05,
                       "hi": [w for w in words[:6] if re.search(r"\d|%|free|new|best", w, re.I)][:2]})
        t += e - s
    # 3) quick montage on the beat
    for _ in range(4 if len(pool) > 4 else 2):
        k, s, e = take(pool, beat, used)
        shots.append({"src": f"c{k}", "in": s, "out": e, "zoom": [1.0, 1.06], "flash": len(shots) % 2 == 0,
                      "track_face": False})
        t += e - s
    # 4) end card hold
    k, s, e = take(pool, 2.2, used)
    shots.append({"src": f"c{k}", "in": s, "out": e, "zoom": [1.0, 1.1], "track_face": False})
    t += e - s

    title_top = ("INTRODUCING" if launch else (name.upper() or "NEW"))
    title_accent = (name.upper() if launch else (offer.upper() or ""))
    end_text = cta.upper()
    end_accent = (handle or name).upper()
    return {
        "out": "clip_01.mp4",
        "sources": _sources(clips, music),
        "frame": {"mode": "fill", "height": 1050},
        "shots": shots,
        "speech": [],
        "captions": {"style": "box_karaoke", "y": 1360, "chunks": chunks},
        "title": {"text": title_top[:28], "accent": title_accent[:28], "start": 0, "end": min(2.6, shots[0]["out"] - shots[0]["in"] + 0.3)},
        "end_card": {"text": end_text[:20], "accent": end_accent[:24], "seconds": min(2.2, shots[-1]["out"] - shots[-1]["in"])},
        "music": mus,
        "sfx": "auto",
        "summary": {"recipe": "launch" if launch else "promo", "bpm": a.get("bpm"), "shots": len(shots), "seconds": round(t, 1)},
    }


def montage(clips, details, music=None, travel=False):
    """Cut-to-the-beat montage of the best shots. Optional title (e.g. place and date) and end card."""
    pool = shot_pool(clips)
    if not pool:
        raise ValueError("No usable shots found in the uploaded clips.")
    mus, mpath = _music(clips, music)
    a = beats.analyze(mpath) if mpath else {"bpm": None}
    beat = 60 / a["bpm"] if a.get("bpm") else 0.6
    while beat < 0.4:
        beat *= 2
    target = float(details.get("seconds") or (24 if travel else 15))
    if mpath:
        target = min(target, duration(mpath) - 0.5)
    shots, used, t, n = [], set(), 0.0, 0
    while t < target and n < 60:
        # mostly one-beat cuts, every fourth shot holds for two beats so it breathes
        length = beat * (2 if n % 4 == 3 else 1)
        k, s, e = take(pool, length, used)
        shots.append({"src": f"c{k}", "in": s, "out": e, "zoom": [1.0, 1.07 if n % 2 else 1.03],
                      "flash": n % 4 == 0 and n > 0, "track_face": False})
        t += e - s
        n += 1
    title = (details.get("title") or "").strip()
    plan = {
        "out": "clip_01.mp4",
        "sources": _sources(clips, music),
        "frame": {"mode": "fill", "height": 1050},
        "shots": shots,
        "speech": [],
        "captions": {"chunks": []},
        "music": mus,
        "sfx": [] if mus else "auto",
        "summary": {"recipe": "travel" if travel else "montage", "bpm": a.get("bpm"), "shots": len(shots), "seconds": round(t, 1)},
    }
    if title:
        parts = title.upper().split(" ", 1)
        plan["title"] = {"text": parts[0][:24], "accent": (parts[1] if len(parts) > 1 else "")[:24], "start": 0, "end": 2.2}
    if details.get("end_text"):
        plan["end_card"] = {"text": details["end_text"].upper()[:20], "accent": "", "seconds": 1.6}
    return plan


RECIPES = {
    "promo": lambda c, d, m: promo(c, d, m),
    "launch": lambda c, d, m: promo(c, d, m, launch=True),
    "montage": lambda c, d, m: montage(c, d, m),
    "travel": lambda c, d, m: montage(c, d, m, travel=True),
}


if __name__ == "__main__":
    kind, out_dir, details_file = sys.argv[1], Path(sys.argv[2]), sys.argv[3]
    rest = sys.argv[4:]
    music = None
    if "--music" in rest:
        i = rest.index("--music")
        music = rest[i + 1]
        rest = rest[:i] + rest[i + 2:]
    details = json.loads(Path(details_file).read_text(encoding="utf-8"))
    plan = RECIPES[kind](rest, details, music)
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / "plan.json").write_text(json.dumps(plan, indent=1), encoding="utf-8")
    print(json.dumps(plan["summary"]))
