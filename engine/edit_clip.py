"""Applies a chat edit to one clip of a web-app project and re-renders only that clip.

    python edit_clip.py <project_dir> <clip_number> <message_file>

Writes <project_dir>/edits/clip_XX.json with {"state": "running" | "done" | "failed", "replies": [...]}
so the web app can show progress, and updates result.json when done.
"""
import json
import re
import os
import sys
import time
import traceback
from pathlib import Path

proj = Path(sys.argv[1]).resolve()
n = int(sys.argv[2])
message = Path(sys.argv[3]).read_text(encoding="utf-8").strip()
os.environ["EDITMATE_WORK"] = str(proj / "work")
os.environ["EDITMATE_OUT"] = str(proj / "out")
_s = json.loads((proj / "settings.json").read_text(encoding="utf-8")) if (proj / "settings.json").exists() else {}
os.environ["EDITMATE_ASPECT"] = _s.get("aspect") or "9:16"
os.environ["EDITMATE_BRIEF"] = _s.get("brief") or ""
if _s.get("music"):
    os.environ["EDITMATE_MUSIC_FILE"] = _s["music"]
os.environ["PRESENCE_ACCENT"] = str((_s.get("brand") or {}).get("accent") or "")
sys.path.insert(0, str(Path(__file__).parent))

import pipeline  # noqa: E402
import tweak  # noqa: E402

edits = proj / "edits"
edits.mkdir(exist_ok=True)
state_file = edits / f"clip_{n:02d}.json"


def state(s, **extra):
    state_file.write_text(json.dumps({"state": s, "updated": time.time(), "message": message, **extra}), encoding="utf-8")


def footage_edit():
    """Footage recipes (promo, launch, montage, travel) keep a reel plan, not a transcript plan."""
    import edit_reel
    import reel
    work = proj / "work"
    plan_path = work / "reel_plan.json"
    plan = json.loads(plan_path.read_text(encoding="utf-8"))
    hist = edits / "history"
    hist.mkdir(exist_ok=True)
    snaps = sorted(hist.glob("reel_*.json"))
    if re.match(r"\s*(undo|go back|revert|previous version|put it back)", message, re.I):
        if not snaps:
            replies, changed = ["Nothing to undo yet."], False
        else:
            plan = json.loads(snaps[-1].read_text(encoding="utf-8"))
            snaps[-1].unlink()
            replies, changed = ["Went back to the version before your last edit."], True
    else:
        before = json.dumps(plan, ensure_ascii=False)
        replies, changed = edit_reel.apply(plan, message, work)
        if changed:
            (hist / f"reel_{int(time.time() * 1000)}.json").write_text(before, encoding="utf-8")
    if changed:
        plan["out"] = str(proj / "out" / f"clip_{n:02d}.mp4")
        plan_path.write_text(json.dumps(plan, indent=1), encoding="utf-8")
        reel.build(plan_path)
        res = json.loads((proj / "result.json").read_text(encoding="utf-8"))
        hook = " ".join(x for x in [(plan.get("title") or {}).get("text", ""), (plan.get("title") or {}).get("accent", "")] if x).strip()
        for c in res["clips"]:
            if c["file"] == f"clip_{n:02d}.mp4" and hook:
                c["hook"] = hook.title()
        (proj / "result.json").write_text(json.dumps(res, ensure_ascii=False), encoding="utf-8")
    state("done", replies=replies, changed=changed)


try:
    state("running")
    if not (proj / "work" / "plan.json").exists() and (proj / "work" / "reel_plan.json").exists():
        footage_edit()
        sys.exit(0)
    plan = pipeline.load("plan.json")
    clip = plan["clips"][n - 1]
    words = pipeline.load("words.json")["words"]
    in_clip = [w for w in words if clip["start_word"] <= w["i"] <= clip["end_word"]]
    hist = edits / "history"
    hist.mkdir(exist_ok=True)
    snaps = sorted(hist.glob(f"clip_{n:02d}_*.json"))
    if message.startswith("transcript:"):
        # from the transcript editor: {"drop": [...], "keep": [...], "fix": {i: text}, "start_word", "end_word"}
        t = json.loads(message[len("transcript:"):])
        before = json.dumps(clip, ensure_ascii=False)
        o = clip.setdefault("options", {})
        lo = max(0, int(t.get("start_word", clip["start_word"])))
        hi = min(len(words) - 1, int(t.get("end_word", clip["end_word"])))
        if hi - lo < 2:
            raise ValueError("A clip needs at least a few words.")
        old = (clip["start_word"], clip["end_word"], sorted(o.get("drop_words", [])), sorted(o.get("keep_words", [])), o.get("fix_words") or {})
        clip["start_word"], clip["end_word"] = lo, hi
        o["drop_words"] = sorted({int(i) for i in t.get("drop", [])})
        o["keep_words"] = sorted({int(i) for i in t.get("keep", [])})
        o["fix_words"] = {str(int(k)): str(v)[:40] for k, v in (t.get("fix") or {}).items() if str(v).strip()}
        new = (lo, hi, o["drop_words"], o["keep_words"], o["fix_words"])
        changed = new != old
        parts = []
        if (lo, hi) != old[:2]:
            parts.append("moved the start and end")
        if o["drop_words"] != old[2]:
            parts.append(f"{len(o['drop_words'])} word{'s' if len(o['drop_words']) != 1 else ''} cut")
        if o["keep_words"] != old[3]:
            parts.append(f"{len(o['keep_words'])} brought back")
        if o["fix_words"] != old[4]:
            parts.append(f"{len(o['fix_words'])} caption fix{'es' if len(o['fix_words']) != 1 else ''}")
        replies = [("Transcript edit: " + ", ".join(parts) + ".") if parts else "No changes to the transcript."]
        if changed:
            (hist / f"clip_{n:02d}_{int(time.time() * 1000)}.json").write_text(before, encoding="utf-8")
    elif re.match(r"\s*(undo|go back|revert|previous version|put it back)", message, re.I):
        # checkpoint restore: the clip exactly as it was before the last edit
        if not snaps:
            replies, changed = ["Nothing to undo yet."], False
        else:
            plan["clips"][n - 1] = clip = json.loads(snaps[-1].read_text(encoding="utf-8"))
            snaps[-1].unlink()
            replies, changed = ["Went back to the version before your last edit."], True
    else:
        before = json.dumps(clip, ensure_ascii=False)
        replies, changed = tweak.apply(clip, message, in_clip)
        if changed:
            (hist / f"clip_{n:02d}_{int(time.time() * 1000)}.json").write_text(before, encoding="utf-8")
    if changed:
        pipeline.save("plan.json", plan)
        pipeline.render(n)
        r = next(x for x in pipeline.load("render.json") if x["clip"] == f"clip_{n:02d}.mp4")
        res = json.loads((proj / "result.json").read_text(encoding="utf-8"))
        for c in res["clips"]:
            if c["file"] == r["clip"]:
                c.update(hook=clip.get("hook"), seconds=r["output_seconds"], style=r.get("style"),
                         broll=r.get("broll"), sfx=r.get("sfx"))
        (proj / "result.json").write_text(json.dumps(res, ensure_ascii=False), encoding="utf-8")
    state("done", replies=replies, changed=changed)
except Exception as err:
    traceback.print_exc()
    state("failed", replies=[f"That edit failed: {str(err)[:200]}"])
    sys.exit(1)
