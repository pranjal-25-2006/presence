"""Finds the beat of a music track so montage and promo cuts land on it. Local, numpy only.

    python beats.py <audio_or_video>

Method: energy envelope -> onset strength -> autocorrelation for the tempo (70-180 BPM),
then the beat phase with the strongest onsets. Good enough for cutting reels; not a DJ tool.
"""
import subprocess
import sys

import numpy as np

SR = 11025
HOP = 256   # ~23 ms


def _audio(path, seconds=None):
    cmd = ["ffmpeg", "-v", "error", "-i", str(path), "-vn", "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"]
    if seconds:
        cmd[3:3] = ["-t", str(seconds)]
    raw = subprocess.run(cmd, capture_output=True).stdout
    return np.frombuffer(raw, dtype=np.float32)


def analyze(path, seconds=None):
    """Returns {"bpm": float, "beats": [seconds...], "duration": float}. bpm is None if the audio is silent."""
    x = _audio(path, seconds)
    dur = len(x) / SR
    if len(x) < SR * 2 or float(np.abs(x).max(initial=0)) < 1e-3:
        return {"bpm": None, "beats": [], "duration": dur}
    n = len(x) // HOP
    frames = x[: n * HOP].reshape(n, HOP)
    energy = np.log1p(100 * (frames ** 2).mean(axis=1))
    onset = np.maximum(0, np.diff(energy, prepend=energy[0]))
    onset = onset - onset.mean()
    fps = SR / HOP
    ac = np.correlate(onset, onset, mode="full")[len(onset) - 1:]
    lo, hi = int(fps * 60 / 180), int(fps * 60 / 70)
    lag = lo + int(np.argmax(ac[lo:hi]))
    bpm = 60 * fps / lag
    # phase: which offset inside one beat period collects the most onset energy
    best = max(range(lag), key=lambda p: onset[p::lag].sum())
    beats = [round(i / fps, 3) for i in range(best, n, lag)]
    return {"bpm": round(bpm, 1), "beats": beats, "duration": round(dur, 2)}


def cut_points(path, every=2, start=0.0, fallback=0.8, total=None):
    """Times to cut on: every Nth beat after `start`. Falls back to a steady pace without music."""
    a = analyze(path) if path else {"bpm": None, "beats": []}
    if a["bpm"]:
        pts = [b for b in a["beats"] if b >= start][::every]
    else:
        end = total or 30
        pts = [round(start + k * fallback, 3) for k in range(int((end - start) / fallback) + 1)]
    return pts, a.get("bpm")


if __name__ == "__main__":
    r = analyze(sys.argv[1])
    print(r["bpm"], "bpm,", len(r["beats"]), "beats, first:", r["beats"][:8])
