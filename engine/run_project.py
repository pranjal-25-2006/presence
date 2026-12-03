"""Runs the whole edit for one web-app project.

    python run_project.py <project_dir> <settings.json>

settings.json:
  {"videos": ["...", ...], "video": "<first video>", "music": "..." | null, "reference": "..." | null,
   "edit_type": "auto|clips|talking|ugc|promo|launch|montage|travel",
   "language": "auto|en|hi|...", "style": "bold_pop", "brief": "...", "details": {...}}

Speech-based types (clips, talking, ugc) transcribe and cut on what is said.
Footage-based types (promo, launch, montage, travel) cut shots to the music and put text on screen.
Writes <project_dir>/status.json after every stage and <project_dir>/result.json at the end.
"""
import json
import os
import re
import subprocess
import sys
import time
import traceback
from pathlib import Path

proj = Path(sys.argv[1]).resolve()
settings = json.loads(Path(sys.argv[2]).read_text(encoding="utf-8"))
os.environ["EDITMATE_WORK"] = str(proj / "work")
os.environ["EDITMATE_OUT"] = str(proj / "out")
os.environ["EDITMATE_ASPECT"] = settings.get("aspect") or "9:16"      # read by fmt.py on import
os.environ["EDITMATE_BRIEF"] = settings.get("brief") or ""
if settings.get("music"):
    os.environ["EDITMATE_MUSIC_FILE"] = settings["music"]
os.environ["PRESENCE_ACCENT"] = str((settings.get("brand") or {}).get("accent") or "")
sys.path.insert(0, str(Path(__file__).parent))

import pipeline  # noqa: E402  (reads the env vars above)
import autoplan  # noqa: E402

SPEECH_TYPES = {"clips", "talking", "ugc"}
FOOTAGE_TYPES = {"promo", "launch", "montage", "travel"}
STAGES = {
    "speech": ["Preparing video", "Transcribing speech", "Finding the best moments", "Editing clips", "Finishing up"],
    "footage": ["Preparing clips", "Finding the best shots", "Cutting to the beat", "Finishing up"],
}
videos = settings.get("videos") or [settings["video"]]
stages = STAGES["speech"]


def status(stage, state="running", **extra):
    data = {"stage": stage, "stages": stages, "state": state, "updated": time.time(), **extra}
    (proj / "status.json").write_text(json.dumps(data), encoding="utf-8")


def duration(path):
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
                       capture_output=True, text=True)
    try:
        return float(r.stdout.strip())
    except ValueError:
        return 0.0


def choose_type(kind, brief):
    """Auto mode: pick an edit type from the prompt words, else from the footage."""
    if kind and kind != "auto":
        return kind
    b = (brief or "").lower()
    for words, t in [(r"\blaunch|introduc|coming soon", "launch"), (r"\bpromo|\bad\b|advert|product|sale|offer|shop", "promo"),
                     (r"\bugc\b|testimonial|review", "ugc"), (r"travel|trip|vacation|holiday", "travel"),
                     (r"montage|highlight reel|recap|vlog|event", "montage"),
                     (r"podcast|clips|shorts|interview", "clips"), (r"talking|talking.head|one take", "talking")]:
        if re.search(words, b):
            return t
    if len(videos) > 1:
        return "montage"
    return "clips" if duration(videos[0]) > 180 else "talking"


def run_speech(kind):
    status(stages[0])
    pipeline.ingest(videos[0])
    status(stages[1])
    lang = settings.get("language") or "auto"
    pipeline.transcribe(None if lang == "auto" else lang, "translate")
    status(stages[2])
    words = pipeline.load("words.json")["words"]
    if not words:
        raise RuntimeError("No speech was found in this video. For footage without talking, try Montage or Product promo.")
    whole = kind in ("talking", "ugc")
    style = settings.get("style", "bold_pop")
    if kind == "ugc" and style == "bold_pop":
        style = "hormozi"
    brief = settings.get("brief", "")
    target = settings.get("target_seconds")
    count = settings.get("clip_count")
    if whole and target:
        # a length was asked for: keep the best stretch of about that length instead of the whole take
        whole = False
        brief = f"1 clips under {int(target)} seconds. {brief}"
    elif count and not whole:
        brief = f"{int(count)} clips. {brief}"
    if os.environ.get("ANTHROPIC_API_KEY") and not whole:
        pipeline.plan(brief)
        planner = "claude-haiku-5-5"
    else:
        p = autoplan.plan(words, brief, style, whole=whole)
        pipeline.save("plan.json", p)
        planner = p["planner"]
    plan = pipeline.load("plan.json")
    details = settings.get("details") or {}
    mood = settings.get("music_mood") or "auto"
    brand = settings.get("brand") or None
    for c in plan["clips"]:   # the style picked in the app wins unless the brief named one
        c.setdefault("caption_style", style)
        o = c.setdefault("options", {})
        if brand:
            o["brand"] = dict(brand)   # lower-third + intro/outro cards (Presence)
        if mood != "auto" and o.get("music", "auto") == "auto":
            o["music"] = mood          # the music picked in the app, unless the brief said otherwise
        if kind == "ugc":
            # UGC ad: punchy, upbeat, and a call to action at the end
            if o.get("music", "auto") == "auto":
                o["music"] = "upbeat"
            cta = (details.get("cta") or "").strip()
            handle = (details.get("handle") or details.get("name") or "").strip()
            if cta or handle:
                o["end_card"] = {"text": (cta or "Link in bio").upper(), "accent": handle.upper()}
    # exact settings from the Presence edit plan (the user's prompt, already understood) win over defaults
    extra, clip_over = settings.get("options") or {}, settings.get("clip") or {}
    for c in plan["clips"]:
        o = c.setdefault("options", {})
        for k, v in extra.items():
            if k == "grade":
                o.setdefault("grade", {}).update(v)
            else:
                o[k] = v
        if extra:
            c["caption_style"] = style
        if "hook" in clip_over:
            c["hook"] = str(clip_over["hook"])[:60]
        if clip_over.get("sfx") is False:
            c["sfx"] = False
        if clip_over.get("broll") is False:
            c["broll"] = []
    ref = settings.get("reference")
    if ref and Path(ref).exists():
        # match the reference reel's pacing and colour (local analysis, no AI)
        import reference
        look = reference.analyze(ref, videos[0])
        pipeline.save("reference.json", look)
        brief_named_style = any(k in settings.get("brief", "").lower() for k in autoplan.STYLE_WORDS)
        for c in plan["clips"]:
            o = c.setdefault("options", {})
            o["max_gap"] = look["max_gap"]
            if look.get("grade"):
                o["grade"] = look["grade"]
            if not brief_named_style:
                c["caption_style"] = look["caption_style"]
    pipeline.save("plan.json", plan)
    status(stages[3], clips=len(plan["clips"]))
    pipeline.render()
    status(stages[4])
    rendered = pipeline.load("render.json", [])
    clips = []
    for c, r in zip(plan["clips"], rendered):
        clips.append({"file": r["clip"], "hook": c.get("hook"), "title": c.get("title"), "why": c.get("why"),
                      "seconds": r["output_seconds"], "style": r.get("style"), "broll": r.get("broll"), "sfx": r.get("sfx")})
    meta = pipeline.load("meta.json")
    return {"clips": clips, "planner": planner, "duration": meta["duration"],
            "timings": pipeline.load("timings.json", {}), "reference": pipeline.load("reference.json")}


def run_footage(kind):
    import recipes
    import reel
    status(stages[0])
    details = settings.get("details") or {}
    if kind in ("montage", "travel") and not details.get("title"):
        details["title"] = details.get("name", "")
    status(stages[1])
    music = settings.get("music")
    mood = settings.get("music_mood") or "auto"
    if not music and mood != "none":
        # no track uploaded: an original one is generated locally, so cuts still land on a beat
        import musicgen
        mood = mood if mood in musicgen.MOODS else musicgen.pick_mood(settings.get("brief", ""), "", kind)
        work = proj / "work"
        work.mkdir(parents=True, exist_ok=True)
        music = str(work / f"music_{mood}.wav")
        musicgen.generate(mood, 40, music)
    plan = recipes.RECIPES[kind](videos, details, music)
    # transitions between shots: the person's pick, else dissolves for a travel diary and clean cuts elsewhere
    pick = (settings.get("transition") or "auto").lower()
    plan["transition"] = ("dissolve" if kind == "travel" else "cut") if pick == "auto" else pick
    work = proj / "work"
    work.mkdir(parents=True, exist_ok=True)
    (proj / "out").mkdir(exist_ok=True)
    plan["out"] = str(proj / "out" / "clip_01.mp4")
    plan_path = work / "reel_plan.json"
    plan_path.write_text(json.dumps(plan, indent=1), encoding="utf-8")
    status(stages[2], clips=1)
    t0 = time.time()
    reel.build(plan_path)
    status(stages[3])
    s = plan["summary"]
    label = {"promo": "Product promo", "launch": "Launch video", "montage": "Montage", "travel": "Travel diary"}[kind]
    hook = " ".join(x for x in [plan.get("title", {}).get("text", ""), plan.get("title", {}).get("accent", "")] if x).strip()
    clip = {"file": "clip_01.mp4", "hook": hook.title() or label, "title": label,
            "why": f"{label}: {s['shots']} shots" + (f", cut to {s['bpm']:.0f} BPM" if s.get("bpm") else ", steady pace (no music)"),
            "seconds": s["seconds"], "style": kind, "broll": 0, "sfx": None}
    return {"clips": [clip], "planner": f"{label} recipe (built-in rules)", "duration": sum(duration(v) for v in videos),
            "timings": {"render": {"seconds": round(time.time() - t0, 1)}}, "reference": None}


try:
    kind = choose_type(settings.get("edit_type"), settings.get("brief", ""))
    os.environ["EDITMATE_KIND"] = kind
    if kind in FOOTAGE_TYPES:
        stages = STAGES["footage"]
        result = run_footage(kind)
    else:
        result = run_speech(kind if kind in SPEECH_TYPES else "clips")
    result["edit_type"] = kind
    (proj / "result.json").write_text(json.dumps(result, ensure_ascii=False), encoding="utf-8")
    status("Done", "done", edit_type=kind)
except Exception as err:
    traceback.print_exc()
    status("Failed", "failed", error=str(err)[:400])
    sys.exit(1)
