"""Gap audit: find stretches where the edit shows nothing beyond the bare speaker footage.
Usage: uv run --no-project --with numpy python gap_audit.py EDIT_PREVIEW.mp4 PROXY.mp4 WORDS.json [--min 6] [--thr 3.0]
Compares the rendered preview with the bare proxy at 2 fps (160x90 grey). Frames that differ by less than --thr
are "clean" (speaker only). Prints every clean run longer than --min seconds with what was said, so the lead can
decide whether it is an intended speaker-only beat (opinion, question, emphasis) or a missing visual.
Both files must share the same timeline (preview rendered 1:1 with the final cut); a warning is printed when their
lengths differ by more than two frames. Exits non-zero when a file is missing or ffmpeg cannot read it."""
import argparse, json, os, subprocess, sys
import numpy as np

W, H = 160, 90


def probe(path):
    """(duration in seconds, frame rate) of the first video stream; exits when the file can't be read."""
    if not os.path.isfile(path):
        sys.exit(f"{path} not found")
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
                        "stream=r_frame_rate:format=duration", "-of", "json", path], capture_output=True, text=True)
    try:
        j = json.loads(r.stdout)
        num, _, den = j["streams"][0]["r_frame_rate"].partition("/")
        return float(j["format"]["duration"]), float(num) / float(den or 1)
    except (ValueError, KeyError, IndexError, ZeroDivisionError):
        sys.exit(f"{path} has no readable video stream")


def frames(src):
    p = subprocess.Popen(["ffmpeg", "-nostdin", "-v", "error", "-i", src, "-vf", f"fps=2,scale={W}:{H}", "-f", "rawvideo",
                          "-pix_fmt", "gray", "-"], stdout=subprocess.PIPE)
    out = []
    while True:
        b = p.stdout.read(W * H)
        if len(b) < W * H:
            break
        out.append(np.frombuffer(b, np.uint8).astype(np.int16))
    p.stdout.close()
    if p.wait() != 0:
        sys.exit(f"ffmpeg failed reading {src} (exit {p.returncode})")
    if not out:
        sys.exit(f"no frames read from {src}")
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("edit"); ap.add_argument("proxy"); ap.add_argument("words")
    ap.add_argument("--min", type=float, default=6.0); ap.add_argument("--thr", type=float, default=3.0)
    a = ap.parse_args()
    if not os.path.isfile(a.words):
        sys.exit(f"{a.words} not found")
    (de, fps), (dp, _) = probe(a.edit), probe(a.proxy)
    if abs(de - dp) > 2 / fps:
        print(f"WARNING: the edit is {de:.3f} s and the proxy {dp:.3f} s long ({abs(de - dp) * fps:.1f} frames apart): "
              "they may not share one timeline; only the common part is compared", file=sys.stderr)
    e, p = frames(a.edit), frames(a.proxy)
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
    print(f"speaker-only total {sum(clean) / 2:.0f}s of {n / 2:.0f}s ({100 * sum(clean) / max(n, 1):.0f}%; for reference, "
          "a balanced edit measured about 10%; slid or pushed-in speaker shots count as covered)")


if __name__ == "__main__":
    main()
