"""Is settled text steady? Measures how a bright text region moves frame to frame (centroid of its bright pixels), so a
slow scale drift or a sub-pixel bob that reads as shaking at preview size shows up as numbers (references/motion.md,
section 4). Needs ffmpeg, ffprobe and numpy.
Usage: uv run --no-project --with numpy python text_jitter.py VIDEO START END X Y W H [--thresh 200]
X Y W H: the text box in video pixels (must lie inside the frame); START/END: seconds where the text is settled (not
still typing in). Measured at the video's own frame rate. Steady: the largest frame-to-frame movement is under 0.5 px.
Over 1 px reads as a glitch. Exits 1 with "no text found" when no pixel in the box is brighter than --thresh, and 2 on
a bad file, time range or box."""
import argparse, json, subprocess, sys
import numpy as np

STEADY = 0.5  # px: the largest frame-to-frame move that still reads as steady


def frame_size(path):
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height",
                        "-of", "json", path], capture_output=True, text=True)
    try:
        s = json.loads(r.stdout)["streams"][0]
        return int(s["width"]), int(s["height"])
    except (ValueError, KeyError, IndexError):
        print(f"{path}: not found or no video stream", file=sys.stderr)
        sys.exit(2)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("video"); ap.add_argument("start", type=float); ap.add_argument("end", type=float)
    for k in ("x", "y", "w", "h"):
        ap.add_argument(k, type=int)
    ap.add_argument("--thresh", type=int, default=200, help="brightness of the text pixels (0-255, default 200)")
    a = ap.parse_args()
    if a.end <= a.start:
        ap.error("END must be after START")
    vw, vh = frame_size(a.video)
    if a.w <= 0 or a.h <= 0 or a.x < 0 or a.y < 0 or a.x + a.w > vw or a.y + a.h > vh:
        print(f"the box {a.w}x{a.h} at {a.x},{a.y} is not inside the {vw}x{vh} frame", file=sys.stderr)
        sys.exit(2)
    r = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-ss", str(a.start), "-t", str(a.end - a.start), "-i", a.video,
                        "-vf", f"crop={a.w}:{a.h}:{a.x}:{a.y},format=gray", "-f", "rawvideo", "-"], capture_output=True)
    if r.returncode != 0:
        print(f"ffmpeg failed (exit {r.returncode}): {r.stderr.decode(errors='replace').strip()[-300:]}", file=sys.stderr)
        sys.exit(2)
    fr = np.frombuffer(r.stdout, np.uint8)
    fr = fr[:len(fr) // (a.w * a.h) * a.w * a.h].reshape(-1, a.h, a.w)
    if len(fr) == 0:
        print(f"no frames between {a.start} and {a.end} s", file=sys.stderr)
        sys.exit(2)
    c = []
    for x in fr:
        ys, xs = np.nonzero(x > a.thresh)
        c.append((xs.mean(), ys.mean()) if len(xs) else (np.nan, np.nan))
    c = np.array(c)
    lit = ~np.isnan(c[:, 0])
    if not lit.any():
        print(f"no text found: no pixel in the box is brighter than {a.thresh} (check the box, or lower --thresh)")
        sys.exit(1)
    moves = np.abs(np.diff(c, axis=0))
    step = float(np.nanmax(moves)) if (~np.isnan(moves)).any() else 0.0
    gaps = f" ({int((~lit).sum())} of {len(c)} frames had no text)" if not lit.all() else ""
    print(f"x range {np.nanmax(c[:, 0]) - np.nanmin(c[:, 0]):.2f} px, y range {np.nanmax(c[:, 1]) - np.nanmin(c[:, 1]):.2f} px, "
          f"largest frame-to-frame move {step:.2f} px -> {'steady' if step < STEADY else 'SHAKES'}{gaps}")


if __name__ == "__main__":
    main()
