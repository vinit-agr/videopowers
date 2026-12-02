"""Is settled text steady? Measures how a bright text region moves frame to frame (centroid of its bright pixels), so a
slow scale drift or a sub-pixel bob that reads as shaking at preview size shows up as numbers (references/motion.md,
section 4). Needs ffmpeg and numpy.
Usage: uv run --no-project --with numpy python text_jitter.py VIDEO START END X Y W H [--thresh 200]
X Y W H: the text box in video pixels; START/END: seconds where the text is settled (not still typing in).
Measured at the video's own frame rate. Steady: frame-to-frame movement under about 0.5 px. Over 1 px reads as a glitch."""
import argparse, subprocess
import numpy as np

ap = argparse.ArgumentParser()
ap.add_argument("video"); ap.add_argument("start", type=float); ap.add_argument("end", type=float)
for k in ("x", "y", "w", "h"):
    ap.add_argument(k, type=int)
ap.add_argument("--thresh", type=int, default=200, help="brightness of the text pixels (0-255, default 200)")
a = ap.parse_args()
raw = subprocess.run(["ffmpeg", "-v", "error", "-ss", str(a.start), "-t", str(a.end - a.start), "-i", a.video, "-vf",
                      f"crop={a.w}:{a.h}:{a.x}:{a.y},format=gray", "-f", "rawvideo", "-"], capture_output=True).stdout
fr = np.frombuffer(raw, np.uint8).reshape(-1, a.h, a.w)
c = []
for x in fr:
    ys, xs = np.nonzero(x > a.thresh)
    c.append((xs.mean(), ys.mean()) if len(xs) else (np.nan, np.nan))
c = np.array(c)
step = np.nanmax(np.abs(np.diff(c, axis=0))) if len(c) > 1 else 0
print(f"x range {np.nanmax(c[:, 0]) - np.nanmin(c[:, 0]):.2f} px, y range {np.nanmax(c[:, 1]) - np.nanmin(c[:, 1]):.2f} px, "
      f"largest frame-to-frame move {step:.2f} px -> {'steady' if step < 0.6 else 'SHAKES'}")
