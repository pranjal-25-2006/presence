"""Renders an already-edited project again in another aspect ratio (Presence: one recording, every format).

    python render_format.py <project_dir> <aspect> [clip_number]

Reuses work/ (transcript, plan, B-roll) from run_project.py, so no second transcription.
Writes out/<aspect as WxH>/clip_XX.mp4, e.g. out/9x16/clip_01.mp4.
"""
import json
import os
import shutil
import sys
from pathlib import Path

proj = Path(sys.argv[1]).resolve()
aspect = sys.argv[2]
only = int(sys.argv[3]) if len(sys.argv) > 3 else None
work = proj / "work"
out = proj / "out" / aspect.replace(":", "x")
out.mkdir(parents=True, exist_ok=True)
os.environ["EDITMATE_WORK"] = str(work)
os.environ["EDITMATE_OUT"] = str(out)
os.environ["EDITMATE_ASPECT"] = aspect
_s = json.loads((proj / "settings.json").read_text(encoding="utf-8")) if (proj / "settings.json").exists() else {}
os.environ["EDITMATE_BRIEF"] = _s.get("brief") or ""
os.environ["PRESENCE_ACCENT"] = str((_s.get("brand") or {}).get("accent") or "")
sys.path.insert(0, str(Path(__file__).parent))

# Footage recipes (promo, launch, montage, travel) have a reel plan instead of render.json: build the
# same plan again at this frame size (reel.py reads EDITMATE_ASPECT through fmt).
if not (work / "render.json").exists() and (work / "reel_plan.json").exists():
    import reel  # noqa: E402
    plan = json.loads((work / "reel_plan.json").read_text(encoding="utf-8"))
    plan["out"] = str(out / Path(plan.get("out") or "clip_01.mp4").name)
    tmp = work / f"reel_plan_{aspect.replace(':', 'x')}.json"
    tmp.write_text(json.dumps(plan, indent=1), encoding="utf-8")
    reel.build(tmp)
    print(f"rendered {aspect} into {out}")
    sys.exit(0)

import pipeline  # noqa: E402  (reads the env vars above)

# render.json in work/ belongs to the main format; keep a separate one per aspect
main = work / "render.json"
mine = work / f"render_{aspect.replace(':', 'x')}.json"
backup = work / "render.main.json"
shutil.copyfile(main, backup)
try:
    if mine.exists():
        shutil.copyfile(mine, main)
    pipeline.render(only)
    shutil.copyfile(main, mine)
finally:
    shutil.copyfile(backup, main)
    backup.unlink(missing_ok=True)
print(f"rendered {aspect} into {out}")
