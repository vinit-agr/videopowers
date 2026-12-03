"""Lip sync check: measures lips against voice for every stretch between jump cuts.

The mouth's motion (frame differences inside a small mouth box) is cross-correlated with the voice's energy onsets in
4 s windows; the lag with the best summed correlation is the stretch's offset. Offset > 0 = the picture is LATE
(the lips move after the sound); < 0 = the picture is early. Offsets usually start at one jump cut and hold until a
later one, so read the table stretch by stretch. Within about 3 frames is measuring noise; stretches shorter than
~8 s give no reading. Confirm every flagged stretch by eye on a frame strip before fixing it.

usage:
  uv run --no-project --with numpy python lipsync_check.py VIDEO --mouth X,Y,W,H [--out analysis/lipsync-check.json]
      [--cuts cuts.json] [--from S] [--to S] [--max-lag 18] [--warn 3]
--mouth is the mouth box as fractions of the frame (x, y, width, height; from analysis/head-box.json or a still); a
box reaching past the frame edge is clamped to the frame.
--from/--to: seconds; --to must be after --from (without --to the check runs to the end).
Use the preview proxy (720p is enough). On a render, check only stretches where the speaker is full frame (--from/--to).
--cuts: a JSON list of jump-cut times in seconds (or {"cuts_s": [...]}); without it cuts are detected here.
Frames are streamed in chunks, so memory stays small on a full-length video.
Needs ffmpeg and ffprobe on PATH. Writes only --out, and refuses a file that isn't one of its own reports (the
approved shifts live in their own file)."""
import argparse, json, os, subprocess, sys
import numpy as np

W = 320  # analysis width; the mouth box is cropped from the full-size frame first


def probe(path):
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries",
                        "stream=width,height,r_frame_rate", "-of", "json", path], capture_output=True, text=True, check=True)
    s = json.loads(r.stdout)["streams"][0]
    num, den = s["r_frame_rate"].split("/")
    return int(s["width"]), int(s["height"]), float(num) / float(den)


def mouth_crop(x, y, w, h, vw, vh):
    """The mouth box (fractions) as an even-sized ffmpeg crop (cw, ch, cx, cy) clamped inside a vw x vh frame."""
    even = lambda v: int(v) // 2 * 2  # 4:2:0 video crops to even sizes and positions
    lo = 8 if min(vw, vh) >= 8 else 2
    cw, ch = min(max(lo, even(w * vw)), even(vw)), min(max(lo, even(h * vh)), even(vh))
    cx = min(max(0, even(x * vw)), even(vw - cw))
    cy = min(max(0, even(y * vh)), even(vh - ch))
    return cw, ch, cx, cy


CHUNK = 256  # frames read from ffmpeg at a time; memory stays flat however long the video is


def frames(path, vf, w, h, ss, t, chunk=CHUNK):
    """Yields uint8 gray frames from ffmpeg in chunks of up to `chunk` frames, shape (k, h, w)."""
    cmd = ["ffmpeg", "-nostdin", "-v", "error"] + (["-ss", str(ss)] if ss else []) + ["-i", path] \
        + (["-t", str(t)] if t else []) + ["-vf", vf, "-pix_fmt", "gray", "-f", "rawvideo", "-"]
    p = subprocess.Popen(cmd, stdout=subprocess.PIPE)
    size = w * h
    while True:
        buf = p.stdout.read(size * chunk)
        k = len(buf) // size
        if k:
            yield np.frombuffer(buf[:k * size], np.uint8).reshape(k, h, w)
        if len(buf) < size * chunk:
            break
    p.stdout.close()
    if p.wait() != 0:
        sys.exit(f"ffmpeg failed reading {path} ({vf})")


def diff_stats(chunks):
    """Streams over frame chunks; returns (per-frame mean absolute difference from the previous frame, 0 for the
    first; per-frame mean level). Only one chunk is held at a time, in uint8 (int16 while differencing)."""
    diffs, levels, prev = [], [], None
    for c in chunks:
        c16, px = c.astype(np.int16), c.shape[1] * c.shape[2]
        first = 0.0 if prev is None else np.abs(c16[0] - prev).mean()
        rest = np.abs(np.diff(c16, axis=0)).reshape(len(c) - 1, px).mean(axis=1)
        diffs.append(np.r_[first, rest])
        levels.append(c.reshape(len(c), px).mean(axis=1))
        prev = c16[-1]
    if not diffs:
        return np.zeros(0), np.zeros(0)
    return np.concatenate(diffs), np.concatenate(levels)


def audio_energy(path, fps, ss, t):
    sr = 48000
    cmd = ["ffmpeg", "-nostdin", "-v", "error"] + (["-ss", str(ss)] if ss else []) + ["-i", path] + (["-t", str(t)] if t else []) \
        + ["-vn", "-ac", "1", "-ar", str(sr), "-f", "f32le", "-"]
    a = np.frombuffer(subprocess.run(cmd, capture_output=True, check=True).stdout, np.float32)
    spf = sr / fps
    n = int(len(a) // spf)
    idx = (np.arange(n + 1) * spf).astype(int)
    rms = np.array([np.sqrt((a[idx[i]:idx[i + 1]] ** 2).mean() + 1e-9) for i in range(n)])
    return np.log(rms)


def highpass(x, k=31):
    return x - np.convolve(x, np.ones(k) / k, mode="same")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("video")
    ap.add_argument("--mouth", required=True, help="x,y,w,h as fractions of the frame")
    ap.add_argument("--out")
    ap.add_argument("--cuts")
    ap.add_argument("--from", dest="t0", type=float, default=0.0)
    ap.add_argument("--to", dest="t1", type=float)
    ap.add_argument("--max-lag", type=int, default=18, help="frames searched each way")
    ap.add_argument("--warn", type=float, default=3.0, help="flag stretches off by more than this many frames (the measure is noisy within ~3)")
    a = ap.parse_args()
    if a.t0 < 0:
        ap.error("--from must be 0 or more")
    if a.t1 is not None and a.t1 <= a.t0:
        ap.error(f"--to ({a.t1:g}) must be after --from ({a.t0:g})")

    if a.out and os.path.exists(a.out):
        try:
            with open(a.out, encoding="utf-8") as f:
                ours = "stretches" in json.load(f)
        except (ValueError, TypeError):
            ours = False
        if not ours:
            sys.exit(f"--out {a.out} exists and isn't a lip sync report (the approved shifts?): pick another file")
    vw, vh, fps = probe(a.video)
    x, y, w, h = [float(v) for v in a.mouth.split(",")]
    cw, ch, cx, cy = mouth_crop(x, y, w, h, vw, vh)
    dur = (a.t1 - a.t0) if a.t1 is not None else None
    mm, _ = diff_stats(frames(a.video, f"crop={cw}:{ch}:{cx}:{cy}", cw, ch, a.t0, dur))
    sh = int(round(W * vh / vw / 2) * 2)
    fd, level = diff_stats(frames(a.video, f"scale={W}:{sh}", W, sh, a.t0, dur))
    ae = audio_energy(a.video, fps, a.t0, dur)
    n = min(len(mm), len(fd), len(ae))
    mm, fd, level, ae = mm[:n], fd[:n], level[:n], ae[:n]
    if n < 10 * fps:
        sys.exit("need at least 10 s of video")

    if a.cuts:
        c = json.load(open(a.cuts))
        c = c.get("cuts_s", c.get("cuts", [])) if isinstance(c, dict) else c
        cuts = sorted(int(round((float(s) - a.t0) * fps)) for s in c if a.t0 < float(s) < a.t0 + n / fps)
    else:  # a jump cut = a whole-frame change far above its neighbourhood
        cuts = [i for i in range(2, n - 2)
                if fd[i] > max(3.0, 5 * np.median(fd[max(0, i - 15):i + 15])) and fd[i] == fd[i - 2:i + 3].max()]
    dark = level < 10

    for c in cuts:
        if 0 < c < n:
            mm[c] = mm[c - 1]  # the cut itself is not lip motion
    A = highpass(ae)
    A = np.r_[0, np.diff(A)].clip(0) + A * 0.5  # onsets plus level
    M = highpass(np.log(mm + 1e-3))
    L, win = a.max_lag, int(4 * fps)

    def curve(s, e):
        tot, k = np.zeros(2 * L + 1), 0
        for w0 in range(s + L, e - L - win + 1, win // 2):
            seg = A[w0:w0 + win]
            if seg.std() < 1e-3 or dark[w0:w0 + win].any():
                continue
            cs = [np.corrcoef(seg, M[w0 + g:w0 + g + win])[0, 1] for g in range(-L, L + 1)]
            tot += np.nan_to_num(np.array(cs))
            k += 1
        return tot, k

    def peak(tot):
        i, sub = int(tot.argmax()), 0.0
        if 0 < i < len(tot) - 1:
            y0, y1, y2 = tot[i - 1:i + 2]
            d = y0 - 2 * y1 + y2
            sub = 0.5 * (y0 - y2) / d if d else 0.0
        return i - L + sub

    edges = [0] + [c for c in cuts if 0 < c < n] + [n]
    rows = []
    for s, e in zip(edges[:-1], edges[1:]):
        if dark[s:e].mean() > 0.5:
            continue
        tot, k = curve(s, e)
        row = {"from": round(a.t0 + s / fps, 3), "to": round(a.t0 + e / fps, 3), "windows": k}
        if k:
            srt = np.sort(tot)
            row["offset_frames"] = round(float(peak(tot)), 2)
            row["sharpness"] = round(float((tot.max() - srt[-6]) / k), 3)
            row["flag"] = abs(row["offset_frames"]) > a.warn
        else:
            row["offset_frames"] = None  # too short or silent: check by eye on a frame strip
        rows.append(row)

    report = {"video": a.video, "fps": fps, "mouth": [x, y, w, h], "sign": "offset > 0 = picture late",
              "cuts_s": [round(a.t0 + c / fps, 3) for c in cuts], "stretches": rows}
    if a.out:
        with open(a.out, "w", encoding="utf-8") as f:
            json.dump(report, f, indent=1)
    for r in rows:
        off = "   -  " if r["offset_frames"] is None else f"{r['offset_frames']:+6.2f}"
        print(f"{r['from']:9.2f}-{r['to']:9.2f}  {r['to'] - r['from']:6.1f} s  offset {off} fr  windows {r['windows']:3d}"
              + ("  <- off" if r.get("flag") else ""))
    print(f"{len(cuts)} cuts, {sum(1 for r in rows if r.get('flag'))} stretches off by more than {a.warn} frames")


if __name__ == "__main__":
    main()
