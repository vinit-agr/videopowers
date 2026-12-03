"""Cut a recorded demo into one continuous clip timed to the speaker's words, with speed ramps and no cuts
(references/demo-capture.md, section 2). Each segment maps a stretch of the recording to a stretch of the scene:
typing and waiting run fast, answers play near real speed, holds are slowed.
Usage: python3 demo_ramp.py SRC.mp4 SEGMENTS.json OUT.mp4 [--fps 30000/1001] [--encoder auto]
SEGMENTS.json: [[rec_from, rec_to, out_from, out_to], ...] in seconds, contiguous in both columns (out_from of each
segment = out_to of the one before), out times measured from the scene's first frame. Place each answer's appearance on
the word the speaker says about it (scripts/word_times.py).
--fps: the composition's frame rate (the cut's); default: the recording's own rate (ffprobe). Segment edges are whole
frames counted from the scene's start, so rounding never adds up across segments. A segment with no output frames is
skipped with a message; a segment with no recording time, or recording time past the end of SRC, is an error.
--encoder: default auto, the H.264 encoder env_check.py recommends for this machine (any ffmpeg encoder name works).
After encoding, the output's frame count is checked against the plan (exit 1 when it differs)."""
import argparse, importlib.util, json, os, subprocess, sys
from fractions import Fraction


def resolve_encoder(name):
    """`auto` -> the H.264 encoder env_check.py (next to this script) recommends; any other name is used as given."""
    if name != "auto":
        return name
    enc = None
    try:
        spec = importlib.util.spec_from_file_location(
            "env_check", os.path.join(os.path.dirname(os.path.abspath(__file__)), "env_check.py"))
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        enc = mod.auto_encoder()
    except (OSError, ImportError):
        pass
    if not enc:
        sys.exit("--encoder auto found no H.264 encoder in this ffmpeg (env_check.py); pass --encoder NAME "
                 "(see ffmpeg -encoders)")
    print("encoder:", enc, file=sys.stderr)
    return enc


def probe_duration(path):
    r = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path],
                       capture_output=True, text=True)
    try:
        return float(r.stdout.strip().split("\n")[0])
    except ValueError:
        sys.exit(f"could not read the duration of {path} (missing or not a video?)")


def count_frames(path):
    r = subprocess.run(["ffprobe", "-v", "error", "-count_packets", "-select_streams", "v:0", "-show_entries",
                        "stream=nb_read_packets", "-of", "csv=p=0", path], capture_output=True, text=True)
    try:
        return int(r.stdout.strip().split("\n")[0])
    except ValueError:
        return None


def probe_rate(path):
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=r_frame_rate",
                        "-of", "csv=p=0", path], capture_output=True, text=True)
    rate = r.stdout.strip().split("\n")[0]
    if r.returncode != 0 or "/" not in rate or rate.endswith("/0"):
        sys.exit(f"could not read the frame rate of {path}; pass --fps")
    return rate


def plan(segments, fps):
    """[(rec_from, rec_to, frames)] with frame edges counted from the scene start; problems as messages."""
    if not isinstance(segments, list) or not segments:
        return None, ["SEGMENTS.json has no segments: it must be a list of [rec_from, rec_to, out_from, out_to]"]
    if any(not isinstance(g, list) or len(g) != 4 for g in segments):
        return None, ["every segment must be [rec_from, rec_to, out_from, out_to] (seconds)"]
    for p, q in zip(segments, segments[1:]):
        if abs(p[3] - q[2]) > 1e-6 or abs(p[1] - q[0]) > 1e-6:
            return None, [f"segments must be contiguous: {p} -> {q}"]
    o = segments[0][2]
    out, notes = [], []
    for i, (r0, r1, o0, o1) in enumerate(segments):
        f0, f1 = round((o0 - o) * fps), round((o1 - o) * fps)
        if f1 < f0:
            return None, [f"segment {i} runs backwards in the scene: {segments[i]}"]
        if f1 == f0:
            notes.append(f"segment {i} has no output frames, skipped: {segments[i]}")
            continue
        if r1 <= r0:
            return None, [f"segment {i} has no recording time (rec_to <= rec_from): {segments[i]}"]
        out.append((r0, r1, f1 - f0))
    if not out:
        return None, notes + ["no segment has output frames"]
    return out, notes


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("src"); ap.add_argument("segments"); ap.add_argument("out")
    ap.add_argument("--fps", default=None, help="output frame rate, e.g. 30 or 30000/1001 (default: the recording's)")
    ap.add_argument("--encoder", default="auto", help="ffmpeg video encoder (default auto: env_check.py's pick)")
    a = ap.parse_args()
    rate = a.fps or probe_rate(a.src)
    fps = Fraction(rate)
    segs, notes = plan(json.load(open(a.segments)), fps)
    for n in notes:
        print(n, file=sys.stderr)
    if segs is None:
        sys.exit(1)
    dur = probe_duration(a.src)
    last = max(r1 for _, r1, _ in segs)
    if last > dur + 0.001:
        sys.exit(f"a segment asks for recording time up to {last:g} s but {a.src} is only {dur:.3f} s long; "
                 "fix SEGMENTS.json")
    encoder = resolve_encoder(a.encoder)
    parts = []
    for i, (r0, r1, n) in enumerate(segs):
        k = float(Fraction(n) / fps) / (r1 - r0)  # output length / recording length
        parts.append(f"[0:v]trim={r0}:{r1},setpts=(PTS-STARTPTS)*{k:.6f},fps={rate},tpad=stop_mode=clone:stop=2,"
                     f"trim=end_frame={n},setpts=PTS-STARTPTS[s{i}]")
    fc = ";".join(parts) + ";" + "".join(f"[s{i}]" for i in range(len(segs))) \
        + f"concat=n={len(segs)}:v=1:a=0,format=yuv420p[v]"
    r = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-y", "-i", a.src, "-filter_complex", fc, "-map", "[v]",
                        "-r", rate, "-c:v", encoder, "-b:v", "30M", a.out])
    if r.returncode != 0:
        sys.exit(f"ffmpeg failed (exit {r.returncode}) writing {a.out}")
    total = sum(n for *_, n in segs)
    got = count_frames(a.out)
    if got != total:
        sys.exit(f"{a.out} has {got if got is not None else 'no readable'} frames, the plan has {total}: not usable")
    print("wrote", a.out, f"({total} frames, {float(total / fps):.2f} s at {rate} fps)")


if __name__ == "__main__":
    main()
