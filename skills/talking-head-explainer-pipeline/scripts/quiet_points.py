"""Silent points near given times, for cuts, card fades and clip edges (phase 1, B.3; phase 5 cards and cuts).
Usage: uv run --no-project --with numpy python quiet_points.py MASTER.mp4 123.83 219.02 ... [--db -45] [--span 0.6]
For each time, prints the longest run below --db within +-span seconds and its middle (use the middle):
  123.83: quiet 123.61-123.92 mid 123.77  min -61.2dB
When no stretch is under the threshold, it prints a NO QUIET line with the quietest level found and no cut point:
  219.02: NO QUIET below -45dB within 0.6s  min -38.4dB
and exits with code 1, so a caller never takes a fake cut point; widen --span, move the time, or check by ear."""
import argparse, subprocess, sys
import numpy as np

STEP = 0.01  # seconds between level readings (20 ms windows)


def quiet_run(db, thresh):
    """Longest run of readings below thresh, as (first, end) indexes, or None when there is none."""
    best, s = None, None
    for i, v in enumerate(list(db < thresh) + [False]):
        if v and s is None:
            s = i
        if not v and s is not None:
            if best is None or i - s > best[1] - best[0]:
                best = (s, i)
            s = None
    return best


def levels(src, start, length):
    raw = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-ss", str(max(0.0, start)), "-t", str(length), "-i", src,
                          "-vn", "-ac", "1", "-ar", "16000", "-f", "s16le", "-"], capture_output=True, check=True).stdout
    x = np.frombuffer(raw, np.int16).astype(float) / 32768
    win, hop = 320, 160  # 20 ms windows every 10 ms
    rms = np.array([np.sqrt(np.mean(x[i:i + win] ** 2) + 1e-12) for i in range(0, len(x) - win + 1, hop)])
    return 20 * np.log10(rms) if len(rms) else np.zeros(0)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("src"); ap.add_argument("times", type=float, nargs="+")
    ap.add_argument("--db", type=float, default=-45.0, help="quiet threshold in dBFS (default -45)")
    ap.add_argument("--span", type=float, default=0.6, help="seconds searched each way (default 0.6)")
    a = ap.parse_args()
    missing = 0
    for t in a.times:
        start = max(0.0, t - a.span)
        db = levels(a.src, start, t + a.span - start)
        run = quiet_run(db, a.db) if len(db) else None
        low = f"{db.min():.1f}dB" if len(db) else "no audio"
        if run is None:
            missing += 1
            print(f"{t}: NO QUIET below {a.db:g}dB within {a.span:g}s  min {low}")
            continue
        s0, s1 = start + run[0] * STEP, start + run[1] * STEP
        print(f"{t}: quiet {s0:.2f}-{s1:.2f} mid {(s0 + s1) / 2:.2f}  min {low}")
    sys.exit(1 if missing else 0)


if __name__ == "__main__":
    main()
