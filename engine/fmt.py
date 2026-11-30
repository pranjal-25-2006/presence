"""Output format shared by every renderer. Set EDITMATE_ASPECT before importing (9:16, 1:1, 4:5, 16:9).

Layout numbers elsewhere are designed on a 1080x1920 canvas; sy()/sx() map them to the real frame.
"""
import os

SIZES = {"9:16": (1080, 1920), "1:1": (1080, 1080), "4:5": (1080, 1350), "16:9": (1920, 1080)}
ASPECT = os.environ.get("EDITMATE_ASPECT", "9:16")
if ASPECT not in SIZES:
    ASPECT = "9:16"
W, H = SIZES[ASPECT]
PORTRAIT = H > W
TALL = ASPECT == "9:16"


def sy(y):
    """A y position or height designed for a 1920-high frame, mapped to this frame."""
    return int(round(y * H / 1920))


def sx(x):
    """An x position or width designed for a 1080-wide frame, mapped to this frame."""
    return int(round(x * W / 1080))


def crop_for(w, h):
    """ffmpeg crop (w, h) that cuts a source of w x h to this frame's aspect, keeping as much as possible."""
    r = W / H
    if w / h > r:
        return int(h * r) // 2 * 2, h // 2 * 2
    return w // 2 * 2, int(w / r) // 2 * 2
