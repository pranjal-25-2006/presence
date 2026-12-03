"""Data-driven reel builder.  python reel.py <plan.json>

The plan says *what* the edit is (shots, speech, captions, titles, music, sound effects); this file
does the *how*. Today a human (or Claude in this chat) writes the plan; later the AI planner writes the
same JSON. Nothing in here is specific to one video.

Plan format (all times in seconds; "src" keys refer to plan["sources"]):
{
  "out": "reel.mp4",
  "sources": {"talk": "C:/.../a.mp4", "broll": "C:/.../b.mp4"},
  "frame": {"mode": "fill"},                        # fill: picture enlarged over a blurred copy of itself
  "shots": [{"src": "talk", "in": 4.2, "out": 6.55, "zoom": [1.1, 1.2], "flash": false,
             "track_face": true}, ...],
  "speech": [{"src": "talk", "in": 4.2, "out": 6.55}, ...],     # audio played in this order
  "captions": {"style": "box_karaoke", "y": 1162,
               "chunks": [{"text": "EVERYBODY EATS", "start": 0.04, "end": 0.76, "hi": ["EATS"]}, ...]},
  "title": {"text": "POV: YOU FOUND", "accent": "THE RIGHT CIRCLE", "start": 0, "end": 2.35},
  "end_card": {"text": "FIND YOUR", "accent": "CIRCLE.", "seconds": 1.75},
  "music": {"src": "broll", "under_speech": 0.12, "after_speech": 0.9},
  "sfx": "auto" | [{"name": "whoosh-short", "at": 2.22, "vol": 0.5}, ...]
}
"""
import json
import subprocess
import sys
from pathlib import Path

SFX_DIR = Path.home() / ".claude/skills/hypoedit-media/audio/assets/sfx"  # Pixabay Content License
import fmt  # noqa: E402
W, H = fmt.W, fmt.H


def run(cmd, cwd):
    r = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", cwd=cwd)
    if r.returncode:
        raise SystemExit(f"ffmpeg failed: {r.stderr[-1500:]}")
    return r


# ------------------------------------------------------------------ analysis (no AI needed)
def picture_area(path):
    """Finds the real picture inside letterbox bars. Returns (w, h, x, y).
    Looks at which rows/columns are mostly non-black across several frames, so a thin line of
    text in the bars (e.g. "POV: ...") is not mistaken for picture. Falls back to ffmpeg cropdetect."""
    try:
        import cv2
        import numpy as np
        cap = cv2.VideoCapture(str(path))
        n = int(cap.get(cv2.CAP_PROP_FRAME_COUNT)) or 1
        lits = []
        for k in range(8):
            cap.set(cv2.CAP_PROP_POS_FRAMES, int(n * (k + 0.5) / 8))
            ok, frame = cap.read()
            if ok:
                lits.append(cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY) > 24)
        cap.release()
        if lits:
            def longest_run(profile, thresh=0.45):
                best, start = (0, 0), None
                for i, v in enumerate(list(profile) + [0]):
                    if v >= thresh and start is None:
                        start = i
                    elif v < thresh and start is not None:
                        if i - start > best[1] - best[0]:
                            best = (start, i)
                        start = None
                return best

            def is_bar(profile, a, b):
                """The cut-off edges must be almost entirely black (a little text is allowed),
                otherwise this is dark picture, not a letterbox bar."""
                outside = np.concatenate([profile[:a], profile[b:]])
                return len(outside) == 0 or (outside < 0.05).mean() >= 0.8

            hh, ww = lits[0].shape
            row_p = np.median([l.mean(axis=1) for l in lits], axis=0)
            r0, r1 = longest_run(row_p)
            if r1 - r0 < 100 or not is_bar(row_p, r0, r1):
                r0, r1 = 0, hh
            col_p = np.median([l[r0:r1].mean(axis=0) for l in lits], axis=0)   # columns inside the picture rows only
            c0, c1 = longest_run(col_p)
            if c1 - c0 < 100 or not is_bar(col_p, c0, c1):
                c0, c1 = 0, ww
            return (c1 - c0) // 2 * 2, (r1 - r0) // 2 * 2, c0 // 2 * 2, r0 // 2 * 2
    except Exception as err:
        print("picture check fell back to cropdetect:", err)
    r = subprocess.run(["ffmpeg", "-v", "info", "-t", "6", "-i", str(path), "-vf", "cropdetect=limit=24:round=2:reset=0",
                        "-f", "null", "-"], capture_output=True, text=True, errors="replace")
    found = [ln.split("crop=")[-1].split()[0] for ln in r.stderr.splitlines() if "crop=" in ln]
    if not found:
        return None
    w, h, x, y = map(int, max(set(found), key=found.count).split(":"))
    return w, h, x, y


def face_center_x(path, t_in, t_out, area):
    """Median horizontal position of the largest face in the shot, as a 0..1 fraction of the picture width.
    Uses OpenCV's built-in face detector, so it runs locally with no API. None if no face is found."""
    import cv2
    det = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")
    cap = cv2.VideoCapture(str(path))
    aw, ah, ax, ay = area
    xs = []
    t = t_in
    while t < t_out:
        cap.set(cv2.CAP_PROP_POS_MSEC, t * 1000)
        ok, frame = cap.read()
        if not ok:
            break
        pic = frame[ay:ay + ah, ax:ax + aw]
        small = cv2.resize(pic, (aw // 3, ah // 3))
        faces = det.detectMultiScale(cv2.cvtColor(small, cv2.COLOR_BGR2GRAY), 1.15, 5, minSize=(24, 24))
        if len(faces):
            x, y, fw, fh = max(faces, key=lambda f: f[2] * f[3])
            xs.append((x + fw / 2) * 3 / aw)
        t += 0.25
    cap.release()
    if not xs:
        return None
    xs.sort()
    return xs[len(xs) // 2]


# ------------------------------------------------------------------ shots
def render_shot(n, shot, src_path, area, seg_dir, box_y, fg_w, fg_h):
    aw, ah, ax, ay = area
    if ah / aw >= 1.5 or not fmt.TALL:
        # vertical footage, or a square/landscape output: the picture fills the whole frame
        fg_w, fg_h, box_y = W, H, 0
    dur = shot["out"] - shot["in"]
    frames = round(dur * 30)
    z0, z1 = shot.get("zoom", [1.0, 1.05])
    # window with the foreground's aspect, cut out of the picture; follows the face when asked
    cw = min(aw, round(ah * fg_w / fg_h / 2) * 2)
    ch = min(ah, round(cw * fg_h / fg_w / 2) * 2)
    cx = (aw - cw) / 2
    if shot.get("track_face", True) and cw < aw:
        f = face_center_x(src_path, shot["in"], shot["out"], area)
        if f is not None:
            cx = min(max(0, f * aw - cw / 2), aw - cw)
    cx = int(cx) // 2 * 2
    cy = (ah - ch) // 2 // 2 * 2
    fg = (f"[p]crop={cw}:{ch}:{cx}:{cy},scale={fg_w * 2}:{fg_h * 2},"
          f"zoompan=z='{z0}+({z1}-{z0})*on/{frames}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)'"
          f":d=1:s={fg_w}x{fg_h}:fps=30,eq=contrast=1.07:saturation=1.12[fg]")
    bg = ("[q]scale=270:480:force_original_aspect_ratio=increase,crop=270:480,boxblur=14:2,"
          f"scale={W}:{H},eq=brightness=-0.24:saturation=0.85[bg]")
    tail = ",fade=in:st=0:d=0.08:color=white" if shot.get("flash") else ""
    fc = (f"[0:v]crop={aw}:{ah}:{ax}:{ay},split[p][q];{fg};{bg};"
          f"[bg][fg]overlay=0:{box_y},format=yuv420p{tail}[v]")
    out = seg_dir / f"s{n:02d}.mp4"
    run(["ffmpeg", "-y", "-v", "error", "-ss", f"{shot['in']:.3f}", "-t", f"{dur:.3f}", "-i", str(src_path),
         "-filter_complex", fc, "-map", "[v]", "-frames:v", str(frames), "-r", "30", "-an",
         "-c:v", "libx264", "-preset", "medium", "-crf", "15", str(out)], seg_dir)
    # where the centre of the source picture lands on screen (burned-in captions sit there)
    scale = fg_w / cw
    z = (z0 + z1) / 2
    center_x = W / 2 + ((aw / 2 - cx) * scale - fg_w / 2) * z
    return out, frames / 30, cx, center_x


# ------------------------------------------------------------------ captions / titles
def ts(x):
    m, s = divmod(max(0.0, x), 60)
    return f"0:{int(m):02d}:{s:05.2f}"


def build_ass(plan, total, path, x_at=lambda t: 540):
    """x_at(t): horizontal caption centre at reel time t. It follows burned-in captions in the source
    when the crop moves, so the new caption box keeps covering the old text."""
    import engage
    red, white, yellow = f"{engage.RED}&", "&HFFFFFF&", "&H00D4FF&"
    cap = plan.get("captions", {})
    y = cap.get("y", 1162)
    head = """[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 2
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Cap,Impact,76,&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,1.5,0,3,16,0,5,60,60,0,1
Style: Title,Impact,82,&H00FFFFFF,&H00FFFFFF,&H00000000,&H64000000,0,0,0,0,100,100,1,0,1,6,3,8,70,70,190,1
Style: End,Impact,170,&H00FFFFFF,&H00FFFFFF,&H00000000,&H64000000,0,0,0,0,100,100,2,0,1,8,4,5,60,60,0,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    ev = []
    if plan.get("title"):
        tt = plan["title"]
        accent = f"\\N{{\\c{red}}}{tt['accent']}" if tt.get("accent") else ""
        ev.append(f"Dialogue: 3,{ts(tt.get('start', 0))},{ts(tt['end'])},Title,,0,0,0,,{{\\fad(80,160)}}{tt['text']}{accent}")
    for ch in cap.get("chunks", []):
        words = ch["text"].split()
        hi = set(ch.get("hi", []))
        weights = [len(w) + 2 for w in words]
        span = ch["end"] - ch["start"]
        cur = ch["start"]
        for k in range(len(words)):
            d = span * weights[k] / sum(weights)
            parts = []
            for j, x in enumerate(words):
                if j == k:
                    parts.append(f"{{\\c{red if x in hi else yellow}\\fscx108\\fscy108}}{x}{{\\c{white}\\fscx100\\fscy100}}")
                else:
                    parts.append(f"{{\\c{red if x in hi else white}}}{x}{{\\c{white}}}")
            pop = "{\\fscx92\\fscy92\\t(0,70,\\fscx100\\fscy100)}" if k == 0 else ""
            x = int(x_at(cur + d / 2))
            ev.append(f"Dialogue: 1,{ts(cur)},{ts(cur + d)},Cap,,0,0,0,,{{\\pos({x},{y})}}{pop}{' '.join(parts)}")
            cur += d
    if plan.get("end_card"):
        ec = plan["end_card"]
        s = total - ec.get("seconds", 1.75)
        accent = f"\\N{{\\c{red}}}{ec['accent']}" if ec.get("accent") else ""
        ev.append(f"Dialogue: 4,{ts(s)},{ts(total)},End,,0,0,0,,"
                  f"{{\\pos(540,900)\\fad(120,0)\\fscx70\\fscy70\\t(0,180,\\fscx100\\fscy100)}}{ec['text']}{accent}")
    path.write_text(head + "\n".join(ev) + "\n", encoding="utf-8")


# ------------------------------------------------------------------ sound design
def auto_sfx(plan, shot_starts, speech_end, total):
    """Impact on the hook, whoosh on every cut while someone talks, click/whoosh alternating
    on the montage cuts after the talk, impact under the end card."""
    cues = [{"name": "impact-bass-1", "at": 0.0, "vol": 0.55}]
    for k, t in enumerate(shot_starts[1:], 1):
        if t < speech_end - 0.05:
            cues.append({"name": "whoosh-short", "at": max(0, t - 0.12), "vol": 0.45})
        else:
            cues.append({"name": "whoosh" if k % 2 else "click", "at": max(0, t - 0.08), "vol": 0.5})
    if plan.get("end_card"):
        cues.append({"name": "impact-bass-1", "at": total - plan["end_card"].get("seconds", 1.75), "vol": 0.6})
    return cues


# ------------------------------------------------------------------ main
# ------------------------------------------------------------------ transitions
# names people use -> ffmpeg xfade transitions
TRANSITIONS = {"dissolve": "dissolve", "fade": "fade", "flash": "fadewhite", "wipe": "wipeleft",
               "slide": "slideleft", "zoom": "zoomin"}


def transition_name(value):
    """The xfade name for a plan's "transition", or None for straight cuts."""
    return TRANSITIONS.get(str(value or "").strip().lower())


def join_with_transitions(paths, durs, name, out, cwd, length=0.35):
    """Joins rendered shots with a transition between each pair, without changing timing.
    Every shot but the last holds its final frame a little longer, and each transition starts exactly
    where the next shot used to start, so the total length, captions and music all stay where they were."""
    xf = transition_name(name)
    inputs, fc = [], []
    pads = []
    for k in range(len(paths) - 1):
        # short beat cuts get a shorter transition so the picture never turns to mush
        pads.append(round(max(0.08, min(length, 0.4 * min(durs[k], durs[k + 1]))), 3))
    for k, p in enumerate(paths):
        inputs += ["-i", str(p)]
        pad = f",tpad=stop_mode=clone:stop_duration={pads[k]}" if k < len(pads) else ""
        fc.append(f"[{k}:v]settb=AVTB,fps=30,format=yuv420p{pad}[v{k}]")
    last, t = "v0", 0.0
    for k in range(1, len(paths)):
        t += durs[k - 1]
        fc.append(f"[{last}][v{k}]xfade=transition={xf}:duration={pads[k - 1]}:offset={t:.3f}[j{k}]")
        last = f"j{k}"
    run(["ffmpeg", "-y", "-v", "error", *inputs, "-filter_complex", ";".join(fc), "-map", f"[{last}]",
         "-r", "30", "-c:v", "libx264", "-preset", "medium", "-crf", "15", str(out)], cwd)
    return out


def build(plan_path):
    plan_path = Path(plan_path).resolve()
    plan = json.loads(plan_path.read_text(encoding="utf-8"))
    work = plan_path.parent
    seg = work / "seg"
    aud = work / "aud"
    seg.mkdir(exist_ok=True)
    aud.mkdir(exist_ok=True)
    # a source is a path, or {"path": ..., "area": [w, h, x, y]} to override letterbox detection
    # (needed when text is burned into the bars, which cropdetect counts as picture)
    src, forced = {}, {}
    for k, v in plan["sources"].items():
        src[k] = Path(v["path"] if isinstance(v, dict) else v)
        if isinstance(v, dict) and v.get("area"):
            forced[k] = tuple(v["area"])
    areas = {}
    used = {sh["src"] for sh in plan["shots"] if "src" in sh}
    for k, p in src.items():
        if k not in used:     # e.g. a music file: audio only, no picture to analyse
            continue
        a = forced.get(k) or picture_area(p)
        if not a:
            r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height",
                                "-of", "csv=p=0", str(p)], capture_output=True, text=True)
            w, h = map(int, r.stdout.strip().split(","))
            a = (w, h, 0, 0)
        areas[k] = a
        print(f"source {k}: picture {a[0]}x{a[1]} at {a[2]},{a[3]}")

    fg_w, fg_h = W, plan.get("frame", {}).get("height", 1050)
    box_y = (H - fg_h) // 2
    burned = {k for k, v in plan["sources"].items() if isinstance(v, dict) and v.get("burned_captions")}
    paths, starts, spans, durs, t = [], [], [], [], 0.0
    for n, sh in enumerate(plan["shots"]):
        if "card" in sh or "image" in sh:
            # generated cutaways: a kinetic text card, or a freely licensed stock image (falls back to a card)
            import engage
            engage.BROLL = seg
            out = seg / f"s{n:02d}.mp4"
            secs = float(sh.get("seconds", 1.5))
            img = None
            if "image" in sh:
                img, credit = engage.fetch_image(sh["image"])
                if credit:
                    (work / "CREDITS.txt").open("a", encoding="utf-8").write(credit + "\n")
            if img:
                engage.make_image_clip(img, secs, out)
            else:
                engage.make_card_clip(sh.get("card") or sh["image"], secs, out)
            d = round(secs * 30) / 30
            paths.append(out)
            starts.append(t)
            spans.append((t, t + d, W / 2))
            durs.append(d)
            print(f"shot {n:02d}  {'image' if img else 'card':>5}  {sh.get('image') or sh.get('card')}")
            t += d
            continue
        out, d, cx, center_x = render_shot(n, sh, src[sh["src"]], areas[sh["src"]], seg, box_y, fg_w, fg_h)
        paths.append(out)
        starts.append(t)
        spans.append((t, t + d, center_x if sh["src"] in burned else W / 2))
        durs.append(d)
        print(f"shot {n:02d} {sh['src']:>6} {sh['in']:6.2f}-{sh['out']:6.2f}  crop x={cx}"
              + (f"  captions follow to x={center_x:.0f}" if sh["src"] in burned else ""))
        t += d
    total = t
    (seg / "list.txt").write_text("".join(f"file '{p.name}'\n" for p in paths))
    joined = None
    if transition_name(plan.get("transition")) and len(paths) > 1:
        joined = join_with_transitions(paths, durs, plan["transition"], seg / "joined.mp4", work)
        print(f"joined {len(paths)} shots with {plan['transition']} transitions")

    def x_at(tt):
        for a, b, x in spans:
            if a <= tt < b:
                return min(max(x, 330), W - 330)   # keep a 2-3 word caption on screen
        return W / 2

    ass = work / "reel.ass"
    build_ass(plan, total, ass, x_at)

    wav = ["-ar", "48000", "-ac", "2", "-c:a", "pcm_s16le"]
    sp = plan.get("speech", [])
    for k, s in enumerate(sp):
        d = s["out"] - s["in"]
        run(["ffmpeg", "-y", "-v", "error", "-ss", f"{s['in']}", "-t", f"{d:.3f}", "-i", str(src[s["src"]]), "-vn",
             "-af", f"afade=t=in:d=0.02,afade=t=out:st={d - 0.03:.3f}:d=0.03", *wav, str(aud / f"sp{k}.wav")], work)
    speech_end = sum(s["out"] - s["in"] for s in sp)
    if sp:
        (aud / "sp.txt").write_text("".join(f"file 'sp{k}.wav'\n" for k in range(len(sp))))
        run(["ffmpeg", "-y", "-v", "error", "-f", "concat", "-safe", "0", "-i", str(aud / "sp.txt"),
             "-af", f"loudnorm=I=-14:TP=-1.5:LRA=9,apad=whole_dur={total:.3f}", "-t", f"{total:.3f}", *wav,
             str(aud / "speech.wav")], work)
    else:
        run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo", "-t", f"{total:.3f}",
             *wav, str(aud / "speech.wav")], work)
    mus = plan.get("music")
    inputs = ["-i", str(aud / "speech.wav")]
    mix = ["[0:a]"]
    fc = []
    if mus:
        lo, hi = mus.get("under_speech", 0.12), mus.get("after_speech", 0.9)
        ramp = max(0.0, speech_end - 0.3)
        run(["ffmpeg", "-y", "-v", "error", "-ss", f"{mus.get('in', 0)}", "-t", f"{total:.3f}", "-i", str(src[mus["src"]]),
             "-vn", "-af", f"volume='if(lt(t,{ramp:.2f}),{lo},{lo}+{hi - lo}*min(1,(t-{ramp:.2f})/0.5))':eval=frame,"
             f"afade=t=out:st={total - 0.6:.2f}:d=0.6,apad=whole_dur={total:.3f}", "-t", f"{total:.3f}", *wav,
             str(aud / "music.wav")], work)
        inputs += ["-i", str(aud / "music.wav")]
        mix.append("[1:a]")
    cues = plan.get("sfx", "auto")
    if cues == "auto":
        cues = auto_sfx(plan, starts, speech_end, total)
    base = len(inputs) // 2
    for k, c in enumerate(cues or []):
        p = SFX_DIR / f"{c['name']}.mp3"
        if not p.exists():
            continue
        inputs += ["-i", str(p)]
        i = len(inputs) // 2 - 1
        fc.append(f"[{i}:a]aresample=48000,aformat=channel_layouts=stereo,volume={c['vol']},adelay={int(c['at'] * 1000)}:all=1[x{k}]")
        mix.append(f"[x{k}]")
    fc.append(f"{''.join(mix)}amix=inputs={len(mix)}:duration=first:normalize=0,alimiter=limit=0.89[a]")
    run(["ffmpeg", "-y", "-v", "error", *inputs, "-filter_complex", ";".join(fc), "-map", "[a]",
         "-t", f"{total:.3f}", *wav, str(aud / "mix.wav")], work)

    out = work / plan.get("out", "reel.mp4")
    video_in = ["-i", str(joined)] if joined else ["-f", "concat", "-safe", "0", "-i", str(seg / "list.txt")]
    run(["ffmpeg", "-y", "-v", "error", *video_in, "-i", str(aud / "mix.wav"),
         "-filter_complex", f"[0:v]subtitles={ass.name},{'vignette=angle=PI/5,' if fmt.TALL else ''}format=yuv420p[v]", "-map", "[v]", "-map", "1:a",
         "-t", f"{total:.3f}", "-c:v", "libx264", "-preset", "slow", "-crf", "18",
         "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", str(out)], work)
    print(f"{out.name}: {total:.2f}s, {len(paths)} shots, {len(cues or [])} sound effects")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print(__doc__)
    else:
        build(sys.argv[1])
