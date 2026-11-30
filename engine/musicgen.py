"""Original background music, synthesised locally (numpy only). No library, no licence, no API.

    python musicgen.py <mood> <seconds> <out.wav>      moods: chill, upbeat, cinematic, hype

Each mood is a tempo, a chord loop and a drum pattern played by simple synth voices (pads, bass,
plucks, kick, clap, hats). It's built to sit under speech at low volume, not to be a hit song.
Returns the exact BPM so montage cuts can land on the beat without detecting it.
"""
import sys
import wave

import numpy as np

SR = 44100

MOODS = {
    #            bpm  chords (MIDI roots + intervals)                                         drums       swing
    "chill":     (82, [(57, (0, 3, 7, 10)), (53, (0, 4, 7, 11)), (48, (0, 4, 7, 11)), (55, (0, 4, 7, 9))], "lofi", 0.12),
    "upbeat":    (112, [(48, (0, 4, 7)), (55, (0, 4, 7)), (57, (0, 3, 7)), (53, (0, 4, 7))], "four", 0.0),
    "cinematic": (72, [(50, (0, 3, 7)), (46, (0, 4, 7)), (53, (0, 4, 7)), (48, (0, 4, 7))], "boom", 0.0),
    "hype":      (140, [(45, (0, 3, 7)), (41, (0, 4, 7)), (48, (0, 4, 7)), (43, (0, 4, 7))], "trap", 0.0),
}


def hz(m):
    return 440.0 * 2 ** ((m - 69) / 12)


def env(n, a, d, s_level, r):
    """attack/decay/sustain/release envelope over n samples (times in samples)."""
    e = np.full(n, s_level, dtype=np.float32)
    a, d, r = max(1, a), max(1, d), max(1, r)
    e[:a] = np.linspace(0, 1, a)
    e[a:a + d] = np.linspace(1, s_level, len(e[a:a + d]))
    e[-r:] *= np.linspace(1, 0, r)
    return e


def lowpass(x, cutoff):
    a = np.exp(-2 * np.pi * cutoff / SR)
    y = np.empty_like(x)
    acc = 0.0
    for i in range(len(x)):          # one-pole, fine at these lengths
        acc = (1 - a) * x[i] + a * acc
        y[i] = acc
    return y


def saw(f, n, phase=0.0):
    t = (np.arange(n) / SR) * f + phase
    return 2 * (t - np.floor(t + 0.5))


def pad(notes, n, bright=900.0):
    out = np.zeros(n, dtype=np.float32)
    for m in notes:
        for det in (-0.08, 0.08):
            out += saw(hz(m + det), n, phase=np.random.rand()).astype(np.float32)
    out = np.convolve(out, np.ones(24) / 24, mode="same").astype(np.float32)   # soften
    out = lowpass(out, bright).astype(np.float32)
    return out * env(n, int(0.25 * SR), int(0.3 * SR), 0.8, int(0.3 * SR)) / max(1, len(notes))


def kick(n=int(0.35 * SR)):
    t = np.arange(n) / SR
    f = 45 + 80 * np.exp(-t * 28)
    return (np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 9)).astype(np.float32)


def noise_hit(n, decay, hp=True):
    x = np.random.randn(n).astype(np.float32)
    if hp:
        x = np.diff(x, prepend=0)
    return x * np.exp(-np.arange(n) / SR * decay).astype(np.float32)


def sub808(f, n):
    t = np.arange(n) / SR
    return (np.tanh(1.6 * np.sin(2 * np.pi * f * t)) * np.exp(-t * 2.2)).astype(np.float32)


def add(buf, x, at, gain=1.0):
    i = int(at * SR)
    if i >= len(buf):
        return
    j = min(len(buf), i + len(x))
    buf[i:j] += gain * x[: j - i]


def generate(mood, seconds, out_path=None, seed=7):
    """Returns (stereo float32 array, bpm). Writes a 16-bit WAV when out_path is given."""
    np.random.seed(seed)
    bpm, chords, drums, swing = MOODS.get(mood, MOODS["chill"])
    beat = 60 / bpm
    bar = beat * 4
    n = int(seconds * SR) + SR
    music = np.zeros(n, dtype=np.float32)
    bass = np.zeros(n, dtype=np.float32)
    perc = np.zeros(n, dtype=np.float32)
    bars = int(seconds / bar) + 2
    k_s, clap = kick(), noise_hit(int(0.18 * SR), 26)
    hat = noise_hit(int(0.05 * SR), 90)
    for b in range(bars):
        root, iv = chords[b % len(chords)]
        t0 = b * bar
        notes = [root + 12 + i for i in iv]
        add(music, pad(notes, int(bar * SR), bright={"cinematic": 600, "chill": 750}.get(mood, 1100)), t0, 0.55)
        if mood == "upbeat":   # 8th-note pluck arpeggio
            for s in range(8):
                m = notes[s % len(notes)] + 12
                nn = int(0.22 * SR)
                p = saw(hz(m), nn).astype(np.float32) * env(nn, 60, int(0.05 * SR), 0.0, 200)
                add(music, lowpass(p, 2400).astype(np.float32), t0 + s * beat / 2, 0.22)
        # bass
        if mood == "hype":
            for s in (0, 1.5, 2.5):
                add(bass, sub808(hz(root - 12), int(beat * 1.4 * SR)), t0 + s * beat, 0.7)
        else:
            nn = int(bar * SR)
            tt = np.arange(nn) / SR
            bl = np.sin(2 * np.pi * hz(root - 12) * tt).astype(np.float32) * env(nn, 400, int(0.2 * SR), 0.7, 3000)
            add(bass, bl, t0, 0.45 if mood != "cinematic" else 0.35)
        # drums
        for s in range(4):
            bt = t0 + s * beat
            if drums == "four":
                add(perc, k_s, bt, 0.9)
                if s in (1, 3):
                    add(perc, clap, bt, 0.35)
                add(perc, hat, bt + beat / 2, 0.18)
            elif drums == "lofi":
                if s in (0, 2):
                    add(perc, k_s, bt + (0.5 * beat if s == 2 else 0), 0.75)
                if s in (1, 3):
                    add(perc, lowpass(clap, 3000).astype(np.float32), bt, 0.3)
                for h in (0, 1):
                    add(perc, hat, bt + h * beat / 2 + (swing * beat / 2 if h else 0), 0.08)
            elif drums == "trap":
                if s == 0:
                    add(perc, k_s, bt, 0.9)
                if s == 2:
                    add(perc, clap, bt, 0.45)
                for h in range(4 if s != 3 else 6):
                    add(perc, hat, bt + h * beat / (4 if s != 3 else 6), 0.12)
            elif drums == "boom" and s == 0 and b % 2 == 0:
                add(perc, kick(int(1.2 * SR)), bt, 0.9)
    if mood == "chill":   # vinyl crackle
        crackle = (np.random.rand(n) > 0.9993).astype(np.float32) * np.random.randn(n).astype(np.float32) * 0.15
        music += crackle
    mix = music + bass + perc
    mix = mix[: int(seconds * SR)]
    fade = int(min(1.0, seconds / 4) * SR)
    mix[:fade] *= np.linspace(0, 1, fade)
    mix[-fade:] *= np.linspace(1, 0, fade)
    mix = np.tanh(mix * 1.2)
    mix /= max(1e-6, np.abs(mix).max()) / 0.6
    # light stereo: pad slightly wider by delaying one side 12 ms
    d = int(0.012 * SR)
    right = np.concatenate([np.zeros(d, dtype=np.float32), mix[:-d]])
    stereo = np.stack([mix, 0.85 * mix + 0.15 * right], axis=1).astype(np.float32)
    if out_path:
        with wave.open(str(out_path), "wb") as w:
            w.setnchannels(2)
            w.setsampwidth(2)
            w.setframerate(SR)
            w.writeframes((stereo * 32767).astype("<i2").tobytes())
    return stereo, bpm


def pick_mood(brief="", style="", kind=""):
    """Mood from the user's words, else from the edit type and caption style."""
    b = (brief or "").lower()
    for word, mood in [("cinematic", "cinematic"), ("epic", "cinematic"), ("emotional", "cinematic"), ("calm", "chill"),
                       ("chill", "chill"), ("lofi", "chill"), ("hype", "hype"), ("energetic", "hype"), ("trap", "hype"),
                       ("upbeat", "upbeat"), ("happy", "upbeat"), ("fun", "upbeat")]:
        if word in b:
            return mood
    if kind in ("ugc", "promo", "launch"):
        return "upbeat"
    if kind in ("montage", "travel"):
        return "hype" if style == "hormozi" else "upbeat"
    if style == "hormozi":
        return "hype"
    if style == "minimal":
        return "cinematic"
    return "chill"


if __name__ == "__main__":
    _, bpm = generate(sys.argv[1], float(sys.argv[2]), sys.argv[3])
    print(sys.argv[1], bpm, "bpm ->", sys.argv[3])
