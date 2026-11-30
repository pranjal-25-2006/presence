"""Prints a clip's transcript with each word's state, for the transcript editor.

    python transcript.py <project_dir> <clip_number>
"""
import json
import os
import sys
from pathlib import Path

proj = Path(sys.argv[1]).resolve()
n = int(sys.argv[2])
os.environ["EDITMATE_WORK"] = str(proj / "work")
os.environ["EDITMATE_OUT"] = str(proj / "out")
sys.path.insert(0, str(Path(__file__).parent))
import pipeline  # noqa: E402

plan = pipeline.load("plan.json")
clip = plan["clips"][n - 1]
words = pipeline.load("words.json")["words"]
sys.stdout.reconfigure(encoding="utf-8")
print(json.dumps(pipeline.transcript(clip, words), ensure_ascii=False))
