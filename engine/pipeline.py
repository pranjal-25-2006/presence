"""EditMate Phase 0 proof of concept.

    python pipeline.py ingest      <video>        -> work/audio.wav, work/meta.json
    python pipeline.py transcribe                 -> work/words.json
    python pipeline.py plan        ["brief"]      -> work/plan.json   (needs ANTHROPIC_API_KEY)
    python pipeline.py render                     -> out/clip_XX.mp4
    python pipeline.py report                     -> out/report.md

Each stage records how long it took in work/timings.json so cost per clip can be measured.
The renderer here is ffmpeg + ASS captions (fast, no browser). HyperFrames templates come later.
"""
import json
import os
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).parent
# The web app runs one pipeline per project and points these at the project's folder.
WORK = Path(os.environ.get("EDITMATE_WORK", ROOT / "work"))
OUT = Path(os.environ.get("EDITMATE_OUT", ROOT / "out"))
WORK.mkdir(parents=True, exist_ok=True)
OUT.mkdir(parents=True, exist_ok=True)

# Anthropic list prices, USD per million tokens (prompts up to 100K tokens).
HAIKU_IN, HAIKU_OUT = 0.10, 0.50


def load(name, default=None):
    p = WORK / name
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else default


def save(name, data):
    (WORK / name).write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")


def timed(stage, seconds, **extra):
    t = load("timings.json", {})
    t[stage] = {"seconds": round(seconds, 2), **extra}
    save("timings.json", t)


def run(cmd):
    r = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if r.returncode != 0:
        sys.exit(f"command failed: {' '.join(map(str, cmd[:6]))} ...\n{r.stderr[-1500:]}")
    return r


# ---------------------------------------------------------------- ingest
def ingest(video):
    t0 = time.time()
    video = Path(video).resolve()
    probe = run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
                 "stream=width,height,r_frame_rate:format=duration", "-of", "json", str(video)])
    info = json.loads(probe.stdout)
    st = info["streams"][0]
    num, den = st["r_frame_rate"].split("/")
    meta = {"video": str(video), "width": st["width"], "height": st["height"],
            "fps": round(int(num) / int(den), 3), "duration": float(info["format"]["duration"])}
    run(["ffmpeg", "-y", "-v", "error", "-i", str(video), "-vn", "-ac", "1", "-ar", "16000", str(WORK / "audio.wav")])
    try:   # find the real picture inside letterbox bars, if any
        from reel import picture_area
        area = picture_area(video)
        if area:
            meta["picture"] = list(area)
    except Exception as err:
        print("letterbox check skipped:", err)
    save("meta.json", meta)
    timed("ingest", time.time() - t0)
    print(meta)


# ---------------------------------------------------------------- transcribe
def add_cuda_dlls():
    """pip's nvidia-* wheels put their DLLs in site-packages/nvidia/*/bin; Windows must be told where."""
    try:
        import nvidia
    except ImportError:
        return
    for base in nvidia.__path__:
        for sub in Path(base).glob("*/bin"):
            os.add_dll_directory(str(sub))
            os.environ["PATH"] = str(sub) + os.pathsep + os.environ["PATH"]


def transcribe(language=None, task="translate", model_name=None):
    model_name = model_name or os.environ.get("WHISPER_MODEL", "large-v3")
    """language: the spoken language, e.g. 'hi' for Hindi/Hinglish (auto-detect can get it wrong).
    task: 'translate' gives English captions whatever the spoken language (the default the product
    uses), 'transcribe' keeps the original words.
    large-v3 is used because the turbo model was not trained for translation."""
    from faster_whisper import WhisperModel
    add_cuda_dlls()
    t0 = time.time()
    opts = dict(word_timestamps=True, vad_filter=True, task=task, language=language or None,
                condition_on_previous_text=False)  # stops repeated-phrase loops like "living in a long time"
    try:
        model = WhisperModel(model_name, device="cuda", compute_type="float16")
        device = "cuda"
        segments, info = model.transcribe(str(WORK / "audio.wav"), **opts)
        segments = list(segments)
    except Exception as err:  # no CUDA libraries: fall back to CPU
        print("GPU unavailable, using CPU:", str(err)[:120], flush=True)
        model = WhisperModel(model_name, device="cpu", compute_type="int8")
        device = "cpu"
        segments, info = model.transcribe(str(WORK / "audio.wav"), **opts)
        segments = list(segments)
    words = []
    for seg in segments:
        for w in seg.words or []:
            words.append({"i": len(words), "w": w.word.strip(), "s": round(w.start, 2), "e": round(w.end, 2)})
    save("words.json", {"language": info.language, "prob": round(info.language_probability, 3), "words": words})
    timed("transcribe", time.time() - t0, device=device, model=model_name, task=task, words=len(words))
    print(f"{info.language} ({info.language_probability:.2f}), {len(words)} words, {time.time() - t0:.1f}s on {device}")


# ---------------------------------------------------------------- plan
PLAN_SCHEMA = {
    "type": "object", "additionalProperties": False, "required": ["clips"],
    "properties": {"clips": {"type": "array", "items": {
        "type": "object", "additionalProperties": False,
        "required": ["start_word", "end_word", "hook", "title", "why", "highlight_words",
                     "caption_style", "broll", "sfx"],
        "properties": {
            "start_word": {"type": "integer"}, "end_word": {"type": "integer"},
            "hook": {"type": "string"}, "title": {"type": "string"}, "why": {"type": "string"},
            "highlight_words": {"type": "array", "items": {"type": "integer"}},
            "caption_style": {"type": "string", "enum": ["bold_pop", "karaoke", "hormozi", "boxed", "minimal"]},
            "broll": {"type": "array", "items": {
                "type": "object", "additionalProperties": False,
                "required": ["at_word", "seconds", "kind", "query", "text"],
                "properties": {
                    "at_word": {"type": "integer"}, "seconds": {"type": "number"},
                    "kind": {"type": "string", "enum": ["image", "card"]},
                    "query": {"type": "string"}, "text": {"type": "string"},
                }}},
            "sfx": {"type": "boolean"},
        }}}},
}

PLAN_SYSTEM = """You are the clip planner inside a short-form video editor.
You receive a transcript as numbered words with start times, and optionally a brief from the user.
Pick the strongest self-contained moments for vertical short videos.

Rules:
- Each clip starts at the beginning of a sentence or thought and ends on a finished thought. Never cut mid-sentence.
- Unless the brief says otherwise: 3 to 6 clips, each 20 to 55 seconds, no overlaps.
- The first 3 seconds must make someone stop scrolling: a question, a bold claim, a number, a surprising statement.
- hook: on-screen headline, at most 7 words, same language and script the speaker uses (write Hindi in Roman letters).
- title: a short caption for posting.
- why: one sentence on why this moment works.
- highlight_words: word indexes inside the clip worth emphasising in the captions (numbers, key nouns). About one in six words.
- caption_style: bold_pop (default talking head), karaoke (word-by-word, best retention), hormozi (1-2 huge words, high energy),
  boxed (readable over busy footage), minimal (calm, premium). Match the energy of the speaker and the brief.
- broll: 2 to 4 cutaways per clip, never in the first 3 seconds and never back to back. Each starts on the word it illustrates
  (at_word) and lasts 1.2 to 2.5 seconds.
  kind "image": a concrete thing being talked about; query is a 2-4 word image search (e.g. "gold bars", "gym workout").
  kind "card": a number, list or punchline shown as big text; text is at most 5 words (e.g. "30 · 100 · 365 DAYS").
  Fill both query and text: text is the fallback card if no image is found.
- sfx: true unless the brief asks for no sound effects. Sound effects are placed automatically on the hook, cutaways and key words.
- Follow the user's brief wherever it conflicts with these defaults."""


def transcript_for_prompt(words):
    lines, line = [], []
    for w in words:
        if not line:
            line.append(f"[{w['i']} @{w['s']:.0f}s]")
        line.append(w["w"])
        if len(line) > 26:
            lines.append(" ".join(line))
            line = []
    if line:
        lines.append(" ".join(line))
    return "\n".join(lines)


def plan(brief=""):
    words = load("words.json")["words"]
    prompt = f"User brief: {brief or '(none)'}\n\nTranscript:\n{transcript_for_prompt(words)}"
    (WORK / "plan_prompt.txt").write_text(PLAN_SYSTEM + "\n\n---\n\n" + prompt, encoding="utf-8")
    if not os.environ.get("ANTHROPIC_API_KEY"):
        print("ANTHROPIC_API_KEY is not set. The prompt is saved to work/plan_prompt.txt.")
        print("Set the key and rerun, or place a plan at work/plan.json by hand.")
        return
    import anthropic
    t0 = time.time()
    client = anthropic.Anthropic()
    msg = client.messages.create(
        model="claude-haiku-5-5", max_tokens=8000, system=PLAN_SYSTEM,
        messages=[{"role": "user", "content": prompt}],
        output_config={"format": {"type": "json_schema", "schema": PLAN_SCHEMA}},
    )
    text = next(b.text for b in msg.content if b.type == "text")
    save("plan.json", json.loads(text))
    cost = msg.usage.input_tokens / 1e6 * HAIKU_IN + msg.usage.output_tokens / 1e6 * HAIKU_OUT
    timed("plan", time.time() - t0, input_tokens=msg.usage.input_tokens,
          output_tokens=msg.usage.output_tokens, usd=round(cost, 5), source="claude-haiku-5-5")
    print(f"plan saved: {msg.usage.input_tokens} in / {msg.usage.output_tokens} out tokens = ${cost:.4f}")


# ---------------------------------------------------------------- render
def keep_intervals(words, max_gap=0.45, pad=0.08):
    """Merge words into speech runs; pauses longer than max_gap are cut out.
    A word marked cut_before (a filler or retake was removed just before it) always starts a new run."""
    runs = []
    for w in words:
        if runs and not w.get("cut_before") and w["s"] - runs[-1][1] <= max_gap:
            runs[-1][1] = w["e"]
        else:
            runs.append([w["s"], w["e"]])
    return [[max(0, a - pad), b + pad] for a, b in runs]


def remap(t, runs):
    """Time in the source -> time after the pauses are removed."""
    out = 0.0
    for a, b in runs:
        if t <= a:
            return out
        if t <= b:
            return out + (t - a)
        out += b - a
    return out


def clip_words(clip, words):
    """The words a clip keeps after its options: trims, filler and retake removal.
    Options live in clip["options"]: trim_start, trim_end (seconds), remove_fillers, remove_retakes."""
    import cleanup
    o = clip.get("options", {})
    cw = [w for w in words if clip["start_word"] <= w["i"] <= clip["end_word"]]
    if cw and o.get("trim_start"):
        t0 = cw[0]["s"] + float(o["trim_start"])
        cw = [w for w in cw if w["s"] >= t0] or cw[-1:]
    if cw and o.get("trim_end"):
        t1 = cw[-1]["e"] - float(o["trim_end"])
        cw = [w for w in cw if w["e"] <= t1] or cw[:1]
    cleaned, rep = cleanup.clean(cw, fillers=o.get("remove_fillers", True), retakes=o.get("remove_retakes", True))
    # transcript edits: words the user deleted, auto-removed words they brought back, caption fixes
    drop = {int(i) for i in o.get("drop_words", [])}
    keep = {int(i) for i in o.get("keep_words", [])}
    fix = {int(k): str(v) for k, v in (o.get("fix_words") or {}).items()}
    if not (drop or keep or fix):
        return cleaned, rep
    final = ({w["i"] for w in cleaned} | (keep & {w["i"] for w in cw})) - drop
    out, prev = [], None
    for w in cw:
        if w["i"] not in final:
            continue
        w = dict(w)
        w.pop("cut_before", None)
        if prev is not None and any(prev < x["i"] < w["i"] for x in cw if x["i"] not in final):
            w["cut_before"] = True
        if w["i"] in fix and fix[w["i"]].strip():
            w["w"] = fix[w["i"]].strip()
        out.append(w)
        prev = w["i"]
    rep = {**rep, "user_cut": len(drop & {w["i"] for w in cw}), "fixed": len(fix)}
    return out, rep


def transcript(clip, words, context=25):
    """Every word of a clip with its state, for the transcript editor: kept, auto (filler or retake
    removed by Pip), cut (deleted by the user) or outside (before / after the clip, can be added)."""
    o = clip.get("options", {})
    kept = {w["i"] for w in clip_words(clip, words)[0]}
    plain = dict(clip, options={k: v for k, v in o.items() if k not in ("drop_words", "keep_words", "fix_words")})
    auto_kept = {w["i"] for w in clip_words(plain, words)[0]}
    drop = {int(i) for i in o.get("drop_words", [])}
    back = {int(i) for i in o.get("keep_words", [])}
    fix = {int(k): v for k, v in (o.get("fix_words") or {}).items()}
    lo, hi = clip["start_word"], clip["end_word"]
    rows = []
    for w in words:
        if w["i"] < lo - context or w["i"] > hi + context:
            continue
        state = ("outside" if w["i"] < lo or w["i"] > hi else "kept" if w["i"] in kept
                 else "cut" if w["i"] in drop else "auto" if w["i"] not in auto_kept else "trimmed")
        rows.append({"i": w["i"], "w": fix.get(w["i"], w["w"]), "orig": w["w"], "s": round(w["s"], 2), "state": state,
                     **({"back": True} if w["i"] in back and w["i"] not in auto_kept else {})})
    return {"start_word": lo, "end_word": hi, "words": rows}


def frame_crop(meta, cw, o):
    """ffmpeg crop for the output aspect. Follows the speaker's face; letterboxed sources on a tall
    frame keep the blurred-fill layout instead."""
    import fmt
    w, h = meta["width"], meta["height"]
    area = meta.get("picture")
    if area and area[1] < h * 0.8:
        if fmt.TALL:
            return "fill:" + ":".join(map(str, area))
        aw, ah, ax, ay = area     # other aspects: crop the real picture, no bars
    else:
        aw, ah, ax, ay = w, h, 0, 0
    cw_, ch_ = fmt.crop_for(aw, ah)
    cx = (aw - cw_) // 2
    if cw_ < aw and o.get("track_face", True):
        try:
            from reel import face_center_x
            f = face_center_x(meta["video"], cw[0]["s"], min(cw[-1]["e"], cw[0]["s"] + 20), (aw, ah, ax, ay))
            if f is not None:
                cx = int(min(max(0, f * aw - cw_ / 2), aw - cw_))
        except Exception as err:
            print("face tracking skipped:", err)
    cy = (ah - ch_) // 2
    return f"crop={cw_}:{ch_}:{ax + cx // 2 * 2}:{ay + cy // 2 * 2}"


def build_pops(ov, n, style, credits):
    """Render emoji pops and picture cards for one clip, positioned for the output frame."""
    import fmt
    import engage
    import overlays
    pops = []
    cap_line = fmt.H - engage.caption_margin(style)
    for k, e in enumerate(ov["emojis"]):
        path = WORK / "broll" / f"clip{n:02d}_e{k}.mov"
        path.parent.mkdir(parents=True, exist_ok=True)
        box = overlays.emoji_clip(e["char"], path)
        y = max(fmt.sy(300), cap_line - fmt.sy(260) - box)
        x = fmt.W - box - fmt.sx(70) if k % 2 else fmt.sx(70)   # alternate sides so they don't land on the face
        pops.append({"kind": "emoji", "path": path, "t": e["t"], "seconds": 1.1, "x": x, "y": y})
    for k, pc in enumerate(ov["pictures"]):
        img, credit = engage.fetch_image(pc["query"])
        if not img:
            continue
        path = WORK / "broll" / f"clip{n:02d}_p{k}.png"
        cwid, chei = overlays.picture_card(img, path)
        x = (fmt.W - cwid) // 2 if fmt.PORTRAIT else fmt.sx(30)   # landscape: top-left corner, clear of a centred speaker
        y = int(fmt.H * 0.40) if fmt.PORTRAIT else fmt.sy(110)   # portrait: below the face, above the captions
        pops.append({"kind": "picture", "path": path, "t": pc["t"], "seconds": pc["seconds"], "x": x, "y": y})
        if credit:
            credits.append(f"clip_{n:02d}: {credit}")
    return pops


def clip_music(clip, n, seconds, style):
    """Background music for a clip: the user's own track if they gave one, else an original track
    generated locally in a mood that fits. "none" turns it off."""
    import musicgen
    o = clip.get("options", {})
    choice = o.get("music", "auto")
    if choice == "none":
        return None
    user = os.environ.get("EDITMATE_MUSIC_FILE")
    if user and Path(user).exists() and choice in ("auto", "user"):
        return {"path": user, "volume": 0.18, "loop": True, "label": "your track"}
    mood = choice if choice in musicgen.MOODS else musicgen.pick_mood(os.environ.get("EDITMATE_BRIEF", ""), style,
                                                                       os.environ.get("EDITMATE_KIND", ""))
    path = WORK / "music" / f"clip_{n:02d}_{mood}.wav"
    path.parent.mkdir(parents=True, exist_ok=True)
    if not path.exists():
        musicgen.generate(mood, seconds + 0.5, path, seed=n)
    return {"path": path, "volume": 0.2, "loop": False, "label": mood}


def punch_moments(cw, rm, highlights, out_len, mode="punch"):
    """Where to punch in: on key words (numbers, long words the planner highlighted), else on every other
    sentence start. Each punch holds ~2s; at least 3.5s between punches so it reads as rhythm, not shake."""
    if mode == "none" or out_len < 6:
        return []
    starts = [rm(w["s"]) for w in cw if w["i"] in highlights]
    sent = [rm(w["s"]) for k, w in enumerate(cw) if k and (w["s"] - cw[k - 1]["e"] > 0.35 or cw[k - 1]["w"].endswith((".", "?", "!")))]
    cands = sorted(set(round(t, 2) for t in starts)) if len(starts) >= out_len / 10 else sorted(set(round(t, 2) for t in starts + sent[1::2]))
    out, last_end = [], 1.0
    for t in cands:
        a = max(0.0, t - 0.05)
        if a < last_end + 3.5 - 2.2 or a > out_len - 1.5:
            continue
        b = min(a + 2.2, out_len - 0.4)
        out.append((round(a, 2), round(b, 2)))
        last_end = b
    return out[:10]


def render(only=None):
    """Cut, crop, caption, B-roll and sound-design every clip in work/plan.json.
    only: a 1-based clip number to re-render just that clip (used by chat edits)."""
    import engage
    meta = load("meta.json")
    words = load("words.json")["words"]
    by_i = {w["i"]: w for w in words}
    plan_data = load("plan.json")
    if not plan_data:
        sys.exit("work/plan.json is missing. Run the plan stage first.")
    only = int(only) if only else None
    previous = {r["clip"]: r for r in load("render.json", [])} if only else {}
    results, credits = [], []
    t_all = time.time()
    for n, clip in enumerate(plan_data["clips"], 1):
        if only and n != only:
            if f"clip_{n:02d}.mp4" in previous:
                results.append(previous[f"clip_{n:02d}.mp4"])
            continue
        t0 = time.time()
        o = clip.get("options", {})
        cw, cleaned = clip_words(clip, words)
        if not cw:
            continue
        runs = keep_intervals(cw, max_gap=float(o.get("max_gap", 0.45)))
        rm = lambda t: remap(t, runs)
        highlights = set(clip.get("highlight_words", []))
        style = clip.get("caption_style", "bold_pop")
        start, end = runs[0][0], runs[-1][1]
        src_len, out_len = end - start, remap(end, runs)

        # react to what is said: emojis, picture cards, number slams (local rules, no AI)
        import overlays
        ov = overlays.plan_overlays(cw, rm, {"emojis": o.get("emojis", True), "pictures": o.get("pictures", True),
                                              "slams": o.get("slams", True)}, hook_until=2.2 if clip.get("hook") else 0.8)
        pops = build_pops(ov, n, style, credits)

        ass_path = WORK / f"clip_{n:02d}.ass"
        ass_path.write_text(engage.build_ass(cw, rm, clip.get("hook", ""), highlights, style,
                                             scale=float(o.get("caption_scale", 1.0)), slams=ov["slams"],
                                             end_card=o.get("end_card"), total=out_len,
                                             brand=o.get("brand")), encoding="utf-8")
        broll = engage.prepare_broll(clip, n, by_i, rm)
        cues = engage.place_sfx(clip, broll, [rm(by_i[i]["s"]) for i in highlights if i in by_i])
        if clip.get("sfx", True) is not False:   # a pop on every emoji, a whoosh on every picture card, a hit on slams
            for p in pops:
                s = engage.sfx("pop" if p["kind"] == "emoji" else "whoosh-short")
                if s:
                    cues.append((s, max(0, p["t"] - (0.12 if p["kind"] == "picture" else 0)), 0.3))
            for s_ in ov["slams"]:
                hit = engage.sfx("impact-bass-2")
                if hit:
                    cues.append((hit, s_["t"], 0.35))
        credits += [f"clip_{n:02d}: {b['credit']}" for b in broll if b["credit"]]
        sel = "+".join(f"between(t,{a:.3f},{b:.3f})" for a, b in runs)
        crop = frame_crop(meta, cw, o)
        punches = punch_moments(cw, rm, highlights, out_len, o.get("zoom", "punch"))
        music = clip_music(clip, n, out_len, style)
        out = OUT / f"clip_{n:02d}.mp4"
        subprocess.run(engage.ffmpeg_args(meta["video"], start, end, sel, crop, ass_path.name, broll, cues, out,
                                          grade=o.get("grade"), pops=pops, music=music, duration=out_len,
                                          progress=o.get("progress", True), punches=punches,
                                          fps=float(meta.get("fps") or 30), studio_sound=bool(o.get("studio_sound", True))),
                       cwd=WORK, check=True)
        results.append({"clip": out.name, "hook": clip.get("hook"), "style": style, "broll": len(broll) + len(pops),
                        "emojis": sum(1 for p in pops if p["kind"] == "emoji"), "slams": len(ov["slams"]),
                        "music": (music or {}).get("label"),
                        "sfx": len(cues), "source_start": round(start, 1), "source_seconds": round(src_len, 1),
                        "output_seconds": round(out_len, 1), "pauses_removed_seconds": round(src_len - out_len, 1),
                        "fillers_removed": cleaned["fillers"], "retake_words_removed": cleaned["retake_words"],
                        "render_seconds": round(time.time() - t0, 1)})
        print(results[-1])
    results.sort(key=lambda r: r["clip"])
    save("render.json", results)
    if credits:
        (OUT / "CREDITS.txt").write_text("\n".join(credits) + "\n", encoding="utf-8")
    timed("render", time.time() - t_all, clips=len(results))


# ---------------------------------------------------------------- report
def report():
    t = load("timings.json", {})
    meta = load("meta.json")
    clips = load("render.json", [])
    words = load("words.json")
    prompt_chars = len((WORK / "plan_prompt.txt").read_text(encoding="utf-8")) if (WORK / "plan_prompt.txt").exists() else 0
    plan_chars = len((WORK / "plan.json").read_text(encoding="utf-8")) if (WORK / "plan.json").exists() else 0
    lines = ["# Phase 0 run report", "",
             f"- Source: {Path(meta['video']).name} ({meta['duration'] / 60:.1f} min, {meta['width']}x{meta['height']})",
             f"- Language detected: {words['language']} ({words['prob']}), {len(words['words'])} words",
             "", "## Time per stage", "", "| Stage | Seconds | Notes |", "|---|---|---|"]
    for k, v in t.items():
        notes = ", ".join(f"{a}={b}" for a, b in v.items() if a != "seconds")
        lines.append(f"| {k} | {v['seconds']} | {notes} |")
    total = sum(v["seconds"] for v in t.values())
    lines += ["", f"Total machine time: {total:.0f}s for {len(clips)} clips "
              f"({total / max(1, len(clips)):.0f}s per clip).", "", "## Clips", "",
              "| Clip | Hook | Source | Output | Pauses cut | Render |", "|---|---|---|---|---|---|"]
    for c in clips:
        lines.append(f"| {c['clip']} | {c['hook']} | {c['source_seconds']}s | {c['output_seconds']}s | "
                     f"{c['pauses_removed_seconds']}s | {c['render_seconds']}s |")
    p = t.get("plan", {})
    lines += ["", "## Planner cost", ""]
    if p.get("usd") is not None:
        lines.append(f"Measured: {p['input_tokens']} input + {p['output_tokens']} output tokens = ${p['usd']} on Claude Haiku 5.5.")
    else:
        est_in, est_out = prompt_chars / 3.2, plan_chars / 3.2
        lines.append(f"Not measured (no API key in this run). Rough estimate from text size: ~{est_in:,.0f} input + "
                     f"~{est_out:,.0f} output tokens = about ${est_in / 1e6 * HAIKU_IN + est_out / 1e6 * HAIKU_OUT:.4f} "
                     "on Claude Haiku 5.5. Hindi text uses more tokens per character, so treat this as a floor.")
    (OUT / "report.md").write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("\n".join(lines))


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    args = sys.argv[2:]
    {"ingest": ingest, "transcribe": transcribe, "plan": plan, "render": render, "report": report}.get(
        cmd, lambda *a: print(__doc__))(*args)
