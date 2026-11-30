"""Reads a reference reel's editing style locally (no AI): pacing and colour.

    python reference.py <reference.mp4> [source.mp4]

Pacing: how often the reel cuts (ffmpeg scene detection), mapped to how hard pauses get cut
and which caption style fits. Colour: average brightness, contrast, saturation and warmth,
compared with the user's own footage to get a grade that moves it towards the reference.
Returns a dict that pipeline.render understands as per-clip options.
"""
import json
import re
import subprocess
import sys


def _frames(path, n=12):
    import cv2
    cap = cv2.VideoCapture(str(path))
    total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT)) or 1
    out = []
    for k in range(n):
        cap.set(cv2.CAP_PROP_POS_FRAMES, int(total * (k + 0.5) / n))
        ok, f = cap.read()
        if ok:
            out.append(cv2.resize(f, (192, int(192 * f.shape[0] / f.shape[1]))))
    cap.release()
    return out


def color_stats(path):
    import cv2
    import numpy as np
    fr = _frames(path)
    if not fr:
        return None
    hsv = [cv2.cvtColor(f, cv2.COLOR_BGR2HSV) for f in fr]
    v = np.concatenate([h[..., 2].ravel() for h in hsv]).astype(float)
    s = np.concatenate([h[..., 1].ravel() for h in hsv]).astype(float)
    b = np.concatenate([f[..., 0].ravel() for f in fr]).astype(float)
    r = np.concatenate([f[..., 2].ravel() for f in fr]).astype(float)
    lit = v > 20   # ignore letterbox bars
    return {"brightness": float(v[lit].mean()), "contrast": float(v[lit].std()), "saturation": float(s[lit].mean()),
            "warmth": float((r[lit] - b[lit]).mean())}


def cut_rate(path, threshold=0.3):
    """Average seconds between cuts. Measured inside the real picture: letterbox bars
    would otherwise water down the scene-change score and hide the cuts."""
    crop = ""
    try:
        from reel import picture_area
        w, h, x, y = picture_area(path)
        crop = f"crop={w}:{h}:{x}:{y},"
    except Exception:
        pass
    r = subprocess.run(["ffmpeg", "-v", "info", "-i", str(path), "-vf", f"{crop}scale=320:-2,select='gt(scene,{threshold})',showinfo",
                        "-an", "-f", "null", "-"], capture_output=True, text=True, errors="replace")
    cuts = len(re.findall(r"pts_time:", r.stderr))
    dur = re.search(r"Duration: (\d+):(\d+):([\d.]+)", r.stderr)
    seconds = int(dur.group(1)) * 3600 + int(dur.group(2)) * 60 + float(dur.group(3)) if dur else 0
    return seconds / (cuts + 1) if seconds else None, cuts, seconds


def analyze(reference, source=None):
    shot, cuts, secs = cut_rate(reference)
    ref = color_stats(reference)
    style = {"reference": {"avg_shot_seconds": round(shot, 2) if shot else None, "cuts": cuts, "seconds": round(secs, 1),
                           "color": {k: round(v, 1) for k, v in (ref or {}).items()}}}
    # pacing -> how tight the edit is, and a caption style that matches the energy
    if shot is None:
        pace = "medium"
    elif shot < 1.3:
        pace = "fast"
    elif shot < 3.0:
        pace = "medium"
    else:
        pace = "slow"
    style["pace"] = pace
    style["max_gap"] = {"fast": 0.22, "medium": 0.4, "slow": 0.7}[pace]
    style["caption_style"] = {"fast": "hormozi", "medium": "bold_pop", "slow": "minimal"}[pace]
    # colour -> grade that moves the source towards the reference (clamped so it never looks broken)
    if ref and source:
        src = color_stats(source)
        if src:
            clamp = lambda x, lo, hi: max(lo, min(hi, x))
            style["grade"] = {
                "contrast": round(clamp(ref["contrast"] / max(src["contrast"], 1), 0.85, 1.3), 3),
                "saturation": round(clamp(ref["saturation"] / max(src["saturation"], 1), 0.7, 1.5), 3),
                "brightness": round(clamp((ref["brightness"] - src["brightness"]) / 255, -0.12, 0.12), 3),
                "warmth": round(clamp((ref["warmth"] - src["warmth"]) / 255, -0.15, 0.15), 3),
            }
    return style


if __name__ == "__main__":
    print(json.dumps(analyze(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else None), indent=1))
