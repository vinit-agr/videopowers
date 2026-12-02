"""Gap audit: find stretches where the edit shows nothing beyond the bare speaker footage.
Usage: uv run --no-project --with numpy python gap_audit.py EDIT_PREVIEW.mp4 PROXY.mp4 WORDS.json [--min 6] [--thr 3.0]
Compares the rendered preview with the bare proxy at 2 fps (160x90 grey). Frames that differ by less than --thr
are "clean" (speaker only). Prints every clean run longer than --min seconds with what was said, so the lead can
decide whether it is an intended speaker-only beat (opinion, question, emphasis) or a missing visual.
Both files must share the same timeline (preview rendered 1:1 with the final cut)."""
import argparse, json, subprocess
import numpy as np

ap = argparse.ArgumentParser()
ap.add_argument("edit"); ap.add_argument("proxy"); ap.add_argument("words")
ap.add_argument("--min", type=float, default=6.0); ap.add_argument("--thr", type=float, default=3.0)
a = ap.parse_args()
W, H = 160, 90

def frames(src):
    p = subprocess.Popen(["ffmpeg", "-v", "error", "-i", src, "-vf", f"fps=2,scale={W}:{H}", "-f", "rawvideo", "-pix_fmt", "gray", "-"],
                         stdout=subprocess.PIPE)
    while True:
        b = p.stdout.read(W * H)
        if len(b) < W * H:
            break
        yield np.frombuffer(b, np.uint8).astype(np.int16)

e, p = list(frames(a.edit)), list(frames(a.proxy))
n = min(len(e), len(p))
clean = [float(np.abs(e[i] - p[i]).mean()) < a.thr for i in range(n)]
words = json.load(open(a.words, encoding="utf-8"))
runs, s = [], None
for i, c in enumerate(clean + [False]):
    if c and s is None:
        s = i
    if not c and s is not None:
        if (i - s) / 2 >= a.min:
            runs.append((s / 2, i / 2))
        s = None
for t0, t1 in runs:
    said = " ".join(w["w"] for w in words if t0 <= w["s"] < t1)
    print(f"{int(t0 // 60)}:{t0 % 60:04.1f}-{int(t1 // 60)}:{t1 % 60:04.1f} ({t1 - t0:.0f}s): {said[:220]}")
print(f"speaker-only total {sum(clean) / 2:.0f}s of {n / 2:.0f}s ({100 * sum(clean) / max(n, 1):.0f}%; for reference, a balanced edit measured about 10%; slid or pushed-in speaker shots count as covered)")
