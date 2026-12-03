"""Motion density of a video: how much of it moves, and where the picture sits still. Compare a version with the
reference videos the reviewer named (references/motion.md, section 1). Needs ffmpeg and numpy.
Usage: uv run --no-project --with numpy python motion_density.py VIDEO [VIDEO ...] [--still 3] [--from S --to S]
Prints per video: events per minute, share of frames in motion, frozen runs longer than --still seconds (count, total,
and their times, so chapter cards and deliberate holds can be told apart from real gaps)."""
import argparse, subprocess, sys
import numpy as np

ap = argparse.ArgumentParser()
ap.add_argument("videos", nargs="+")
ap.add_argument("--still", type=float, default=3.0, help="report still runs longer than this many seconds (default 3)")
ap.add_argument("--from", dest="t0", type=float, default=None)
ap.add_argument("--to", dest="t1", type=float, default=None)
a = ap.parse_args()
if a.t1 is not None and a.t1 <= (a.t0 or 0):
    ap.error("--to must be after --from")
bad = 0
W, H, FPS = 96, 54, 10
for f in a.videos:
    cmd = ["ffmpeg", "-nostdin", "-v", "error"]
    if a.t0 is not None:
        cmd += ["-ss", str(a.t0)]
    if a.t1 is not None:
        cmd += ["-t", str(a.t1 - (a.t0 or 0))]
    cmd += ["-i", f, "-vf", f"fps={FPS},scale={W}:{H},format=gray", "-f", "rawvideo", "-"]
    r = subprocess.run(cmd, capture_output=True)
    if r.returncode != 0:
        print(f"{f}: ffmpeg could not read it ({r.stderr.decode(errors='replace').strip()[-200:]})", file=sys.stderr)
        bad += 1; continue
    fr = np.frombuffer(r.stdout, np.uint8).reshape(-1, H, W).astype(np.float32)
    if len(fr) < 2:
        print(f"{f}: no frames"); continue
    d = np.abs(np.diff(fr, axis=0)).mean(axis=(1, 2))
    mins = len(fr) / FPS / 60
    events = ((d[1:-1] > 3) & (d[1:-1] >= d[:-2]) & (d[1:-1] >= d[2:])).sum()
    moving = (d > 1.2).mean()
    runs, start = [], None
    for i, x in enumerate(d < 0.6):
        if x and start is None:
            start = i
        if not x and start is not None:
            runs.append((start, i)); start = None
    if start is not None:
        runs.append((start, len(d)))
    off = a.t0 or 0
    long = [(off + s / FPS, (e - s) / FPS) for s, e in runs if (e - s) / FPS > a.still]
    print(f"{f}: {mins:.1f} min, events/min {events / mins:.1f}, frames in motion {moving * 100:.0f}%, "
          f"still runs > {a.still:g}s: {len(long)} ({sum(x[1] for x in long):.0f}s)")
    for t, dur in long:
        print(f"   {int(t // 60)}:{t % 60:04.1f}  {dur:.1f}s")
sys.exit(1 if bad else 0)
