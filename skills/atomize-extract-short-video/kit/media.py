"""ffmpeg work: probe, the 480p working copy, where the face sits, and the rough previews.
Needs ffmpeg and ffprobe on PATH. Python stdlib only; OpenCV is used for the face when it is importable."""
from __future__ import annotations

import json
import os
import shutil
import statistics
import subprocess
from pathlib import Path

import paths
import words as W

WORK_H = 480
PREVIEW_W, PREVIEW_H = 480, 854
FACE_STEP = 10.0  # seconds per face reading
FONT_CANDIDATES = [
    "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
    "/System/Library/Fonts/Supplemental/Arial.ttf",
    "/Library/Fonts/Arial Bold.ttf",
    "/Library/Fonts/Arial.ttf",
    "/System/Library/Fonts/Helvetica.ttc",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/TTF/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/dejavu/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
    "C:/Windows/Fonts/arialbd.ttf",
    "C:/Windows/Fonts/arial.ttf",
]
UNIT_WORDS = {"%", "percent", "per", "cent", "dollars", "dollar", "euros", "euro", "pounds", "pound", "cents",
              "k", "thousand", "million", "billion", "hundred", "hours", "hour", "minutes", "minute", "seconds",
              "second", "days", "day", "weeks", "week", "months", "month", "years", "year", "times", "x", "people",
              "steps", "step", "ways", "things", "degrees", "grams", "kilos", "kg", "miles", "km", "points"}


GLUE_AFTER = {"a", "an", "the", "to", "of", "and", "in", "on", "for", "my", "your", "our", "their", "with", "at"}


def need_tools() -> list[str]:
    return [t for t in ("ffmpeg", "ffprobe") if not shutil.which(t)]


_ENCODER: list[str] | None = None


def h264(quality: str) -> list[str]:
    """Video encoder arguments: libx264 when this ffmpeg has it, else a hardware or other H.264 encoder, else
    MPEG-4 (plays in fewer browsers). quality is "work" or "preview"."""
    global _ENCODER
    if _ENCODER is None:
        r = subprocess.run(["ffmpeg", "-hide_banner", "-encoders"], capture_output=True, text=True)
        names = {ln.split()[1] for ln in r.stdout.splitlines() if len(ln.split()) > 1 and ln.startswith(" V")}
        _ENCODER = [e for e in ("libx264", "h264_videotoolbox", "libopenh264", "h264_nvenc", "h264_qsv",
                                "h264_vaapi", "mpeg4") if e in names][:1] or ["mpeg4"]
    enc = _ENCODER[0]
    rate = "1800k" if quality == "work" else "1400k"
    if enc == "libx264":
        return ["-c:v", "libx264", "-preset", "veryfast", "-crf", "26" if quality == "work" else "28"]
    if enc == "mpeg4":
        return ["-c:v", "mpeg4", "-q:v", "4"]
    return ["-c:v", enc, "-b:v", rate]


def run(cmd: list[str]) -> subprocess.CompletedProcess:
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        tail = "\n".join(r.stderr.strip().splitlines()[-12:])
        raise RuntimeError(f"{cmd[0]} failed:\n{tail}")
    return r


def probe(path: Path) -> dict:
    """{"duration", "width", "height", "fps", "audio"} of a media file."""
    r = run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type,width,height,r_frame_rate",
             "-show_entries", "format=duration", "-of", "json", str(path)])
    d = json.loads(r.stdout)
    v = next((s for s in d.get("streams", []) if s.get("codec_type") == "video"), {})
    num, _, den = str(v.get("r_frame_rate", "30/1")).partition("/")
    fps = float(num) / float(den or 1) if float(den or 1) else 30.0
    return {"duration": float(d.get("format", {}).get("duration") or 0.0), "width": v.get("width"),
            "height": v.get("height"), "fps": round(fps, 3),
            "audio": any(s.get("codec_type") == "audio" for s in d.get("streams", []))}


def working_copy(picture: Path, audio: Path, out: Path, fps: float) -> Path:
    """A 480p copy with a keyframe every second: picture from `picture`, sound from `audio`."""
    out.parent.mkdir(parents=True, exist_ok=True)
    tmp = out.with_suffix(".part.mp4")
    cmd = ["ffmpeg", "-y", "-v", "error", "-i", str(picture)]
    if Path(audio) != Path(picture):
        cmd += ["-i", str(audio), "-map", "0:v:0", "-map", "1:a:0"]
    else:
        cmd += ["-map", "0:v:0", "-map", "0:a:0?"]
    g = str(max(1, round(fps)))
    cmd += ["-vf", f"scale=-2:{WORK_H}", *h264("work"), "-g", g, "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", str(tmp)]
    run(cmd)
    os.replace(tmp, out)
    return out


def black_stretches(video: Path, min_s: float = 0.04) -> list[dict]:
    """Stretches where the whole picture is black (ffmpeg blackdetect): [{"start", "end"}] in seconds. A long
    video often has them where it showed a card the clean footage does not hold."""
    r = subprocess.run(["ffmpeg", "-v", "info", "-nostats", "-i", str(video), "-an", "-vf",
                        f"blackdetect=d={min_s}:pix_th=0.10", "-f", "null", "-"], capture_output=True, text=True)
    if r.returncode != 0:
        raise RuntimeError("ffmpeg could not read the working copy for black frames")
    return parse_blackdetect(r.stderr)


def parse_blackdetect(log: str) -> list[dict]:
    import re
    return [{"start": round(float(a), 3), "end": round(float(b), 3)}
            for a, b in re.findall(r"black_start:\s*([\d.]+)\s+black_end:\s*([\d.]+)", log)]


# ---------------------------------------------------------------- face

def _gray_frames(video: Path, w: int, h: int, every: float) -> list[bytes]:
    r = subprocess.run(["ffmpeg", "-v", "error", "-i", str(video), "-vf", f"fps=1/{every},scale={w}:{h},format=gray",
                        "-f", "rawvideo", "-"], capture_output=True)
    if r.returncode != 0:
        raise RuntimeError("ffmpeg could not read frames for the face reading")
    n = w * h
    return [r.stdout[i:i + n] for i in range(0, len(r.stdout) - n + 1, n)]


def face_motion(video: Path, duration: float) -> dict:
    """Where the speaker sits, from movement: in a talking-head shot the head and shoulders move while the
    room stays still. Reads 2 frames a second at 64x36, sums the change per column in the top 60 % of the
    frame, and takes the centre of that change per 10 s stretch."""
    w, h = 64, 36
    frames = _gray_frames(video, w, h, 0.5)
    rows_top = int(h * 0.6)
    readings = []
    per = max(1, int(FACE_STEP / 0.5))
    for k in range(0, max(1, len(frames) - 1), per):
        col = [0.0] * w
        row = [0.0] * rows_top
        for f0, f1 in zip(frames[k:k + per], frames[k + 1:k + per + 1]):
            for y in range(rows_top):
                base = y * w
                for x in range(w):
                    d = abs(f1[base + x] - f0[base + x])
                    if d > 8:
                        col[x] += d
                        row[y] += d
        tot = sum(col)
        t0 = round(k * 0.5, 2)
        if tot < 50:
            continue
        cx = sum(i * v for i, v in enumerate(col)) / tot
        cy = sum(i * v for i, v in enumerate(row)) / sum(row)
        readings.append({"from": t0, "to": round(min(duration, t0 + FACE_STEP), 2),
                         "x": round((cx + 0.5) / w, 3), "y": round((cy + 0.5) / h, 3)})
    return _face_result("motion", readings)


def face_opencv(video: Path, duration: float) -> dict:
    import cv2  # optional: uv run --with opencv-python-headless
    casc = cv2.CascadeClassifier(cv2.data.haarcascades + "haarcascade_frontalface_default.xml")
    cap = cv2.VideoCapture(str(video))
    readings = []
    t = 0.0
    while t < duration:
        cap.set(cv2.CAP_PROP_POS_MSEC, (t + FACE_STEP / 2) * 1000)
        ok, frame = cap.read()
        if ok:
            gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
            faces = casc.detectMultiScale(gray, 1.1, 5, minSize=(gray.shape[0] // 10, gray.shape[0] // 10))
            if len(faces):
                x, y, fw, fh = max(faces, key=lambda f: f[2] * f[3])
                H, Wd = gray.shape
                readings.append({"from": round(t, 2), "to": round(min(duration, t + FACE_STEP), 2),
                                 "x": round((x + fw / 2) / Wd, 3), "y": round((y + fh / 2) / H, 3)})
        t += FACE_STEP
    cap.release()
    return _face_result("opencv", readings)


def _face_result(method: str, readings: list[dict]) -> dict:
    if not readings:
        return {"method": "centre", "x": 0.5, "y": 0.4, "readings": [],
                "note": f"{method}: no reading; the centre of the frame is used"}
    return {"method": method, "x": round(statistics.median(r["x"] for r in readings), 3),
            "y": round(statistics.median(r["y"] for r in readings), 3), "readings": readings}


def face_for(face: dict, pieces: list[dict]) -> dict:
    """The face position for one clip: the median of the readings inside its pieces, else the video's."""
    xs, ys = [], []
    for r in face.get("readings") or []:
        if any(r["from"] < p["end"] and r["to"] > p["start"] for p in pieces):
            xs.append(r["x"])
            ys.append(r["y"])
    if not xs:
        return {"x": face.get("x", 0.5), "y": face.get("y", 0.4), "method": face.get("method", "centre")}
    return {"x": round(statistics.median(xs), 3), "y": round(statistics.median(ys), 3),
            "method": face.get("method", "centre")}


# ---------------------------------------------------------------- captions

def is_number(tok: str) -> bool:
    t = W.norm(tok)
    return bool(t) and (any(ch.isdigit() for ch in t) or t in W.NUMBER_WORDS or t in W.SCALES)


def caption_chunks(cw: list[dict], max_words: int = 4, gap: float = 0.6) -> list[dict]:
    """Group clip words into captions of up to max_words. A chunk breaks at a long pause or a sentence end,
    and never between a number and its unit (or the next number word): such a pair stays together even past
    max_words. Returns [{"text", "s", "e"}] on clip time."""
    chunks: list[list[dict]] = []
    cur: list[dict] = []
    for i, w in enumerate(cw):
        if cur:
            prev = cur[-1]
            glued = is_number(prev["w"]) and not W.SENTENCE_END.search(prev["w"]) and \
                (W.norm(w["w"]) in UNIT_WORDS or is_number(w["w"]) or W.norm(w["w"]).startswith("%"))
            glued = glued or (len(w["w"]) > 1 and w["w"][0] == "-" and w["w"][1].isalnum())  # "front" "-end"
            glued = glued or (W.norm(prev["w"]) in GLUE_AFTER and not W.SENTENCE_END.search(prev["w"])
                              and len(cur) < max_words + 2)
            brk = len(cur) >= max_words or w["clip_s"] - prev["clip_e"] > gap or \
                bool(W.SENTENCE_END.search(prev["w"])) or prev["w"].endswith(",") and len(cur) >= 2
            if brk and not glued:
                chunks.append(cur)
                cur = []
        cur.append(w)
    if cur:
        chunks.append(cur)
    out = []
    for k, c in enumerate(chunks):
        nxt = chunks[k + 1][0]["clip_s"] if k + 1 < len(chunks) else c[-1]["clip_e"] + 0.4
        out.append({"text": W.display_text([x["w"] for x in c]), "s": c[0]["clip_s"], "e": round(min(nxt, c[-1]["clip_e"] + 0.6), 3)})
    return out


def _units(text: str) -> list[str]:
    """Words, with a number and the unit after it kept as one item."""
    out: list[str] = []
    for word in text.split():
        if out and is_number(out[-1].split()[-1]) and not W.SENTENCE_END.search(out[-1]) and \
                (W.norm(word) in UNIT_WORDS or is_number(word) or W.norm(word).startswith("%")):
            out[-1] += " " + word
        else:
            out.append(word)
    return out


def wrap(text: str, width: int) -> str:
    """One line when it fits in `width` characters, else lines balanced in length. A number never ends a line
    away from its unit."""
    units = _units(text)
    if len(text) <= width or len(units) < 2:
        return " ".join(units)
    lines_needed = -(-len(text) // width)
    best = None
    if lines_needed <= 2:
        for k in range(1, len(units)):
            a, b = " ".join(units[:k]), " ".join(units[k:])
            score = max(len(a), len(b))
            if best is None or score < best[0]:
                best = (score, f"{a}\n{b}")
        return best[1]
    lines, cur = [], ""
    for word in units:
        if cur and len(cur) + 1 + len(word) > width:
            lines.append(cur)
            cur = word
        else:
            cur = f"{cur} {word}".strip()
    if cur:
        lines.append(cur)
    return "\n".join(lines)


# ---------------------------------------------------------------- previews

def find_font() -> str | None:
    env = os.environ.get("SHORTS_FONT")
    if env and Path(env).is_file():
        return env
    return next((f for f in FONT_CANDIDATES if Path(f).is_file()), None)


def _fq(path: Path | str) -> str:
    """A path quoted for an ffmpeg filter option."""
    s = str(path).replace("\\", "/").replace(":", "\\:").replace("'", "\\'")
    return f"'{s}'"


def _drawtext(textfile: Path, font: str | None, size: int, y: str, extra: str = "") -> str:
    f = f"fontfile={_fq(font)}:" if font else ""
    return (f"drawtext={f}textfile={_fq(textfile)}:fontsize={size}:fontcolor=white:line_spacing=4:"
            f"expansion=none:box=1:boxcolor=black@0.6:boxborderw=10:x=(w-text_w)/2:y={y}{extra}")


def preview(work: Path, out: Path, pieces: list[dict], cw: list[dict], hook: str, face_x: float,
            sync: list[dict], fps: float, max_words: int = 4) -> Path:
    """A rough 9:16 preview: the pieces back to back from the working copy (lip-sync shifts applied to
    the picture), cropped around the face, plain burned captions, the hook line on top, marked DRAFT."""
    info = probe(work)
    W0, H0 = int(info["width"]), int(info["height"])
    cw_px = min(W0, int(round(H0 * 9 / 16 / 2)) * 2)
    cx = int(round(face_x * W0 - cw_px / 2))
    cx = max(0, min(W0 - cw_px, cx))
    tmpdir = out.parent / f".{out.stem}-text"
    if tmpdir.exists():
        shutil.rmtree(tmpdir)
    tmpdir.mkdir(parents=True)
    font = find_font()
    cmd = ["ffmpeg", "-y", "-v", "error"]
    parts, n_in = [], 0
    for p in pieces:
        a0, a1 = p.get("cut_in", p["start"]), p.get("cut_out", p["end"])
        for a, b, sh in paths.sync_spans(a0, a1, sync):
            cmd += ["-ss", f"{max(0.0, a + sh):.3f}", "-t", f"{b - a:.3f}", "-i", str(work)]
            vi = n_in
            n_in += 1
            ai = vi
            if sh:
                cmd += ["-ss", f"{a:.3f}", "-t", f"{b - a:.3f}", "-i", str(work)]
                ai = n_in
                n_in += 1
            parts.append((vi, ai, b - a))
    fl = []
    for k, (vi, ai, d) in enumerate(parts):
        fl.append(f"[{vi}:v]crop={cw_px}:{H0}:{cx}:0,scale={PREVIEW_W}:{PREVIEW_H},fps={fps},setsar=1,"
                  f"format=yuv420p,trim=duration={d:.3f},setpts=PTS-STARTPTS[v{k}]")
        fl.append(f"[{ai}:a]aresample=48000,atrim=duration={d:.3f},asetpts=PTS-STARTPTS,"
                  f"afade=t=in:d=0.02,afade=t=out:st={max(0.0, d - 0.03):.3f}:d=0.03[a{k}]")
    n = len(parts)
    fl.append("".join(f"[v{k}]" for k in range(n)) + f"concat=n={n}:v=1:a=0[vc]")
    fl.append("".join(f"[a{k}]" for k in range(n)) + f"concat=n={n}:v=0:a=1[ac]")
    # clip time of the captions: the preview starts at the first cut-in, so shift by the lead-in
    lead = pieces[0]["start"] - pieces[0].get("cut_in", pieces[0]["start"])
    draws = []
    hook_f = tmpdir / "hook.txt"
    hook_f.write_text(wrap(hook, 22))
    draws.append(_drawtext(hook_f, font, 30, "h*0.09"))
    draft_f = tmpdir / "draft.txt"
    draft_f.write_text("DRAFT")
    f = f"fontfile={_fq(font)}:" if font else ""
    draws.append(f"drawtext={f}textfile={_fq(draft_f)}:fontsize=18:fontcolor=white@0.85:expansion=none:box=1:boxcolor=red@0.7:"
                 f"boxborderw=5:x=w-text_w-14:y=14")
    offset = _piece_offsets(pieces)
    for k, ch in enumerate(caption_chunks(cw, max_words)):
        tf = tmpdir / f"c{k:03d}.txt"
        tf.write_text(wrap(ch["text"], 20))
        s, e = _to_preview_time(ch["s"], offset) + lead, _to_preview_time(ch["e"], offset) + lead
        draws.append(_drawtext(tf, font, 34, "h*0.70", f":enable='between(t,{s:.3f},{e:.3f})'"))
    fl.append("[vc]" + ",".join(draws) + "[vo]")
    cmd += ["-filter_complex", ";".join(fl), "-map", "[vo]", "-map", "[ac]", *h264("preview"), "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "80k", "-movflags", "+faststart", str(out)]
    out.parent.mkdir(parents=True, exist_ok=True)
    try:
        run(cmd)
    finally:
        shutil.rmtree(tmpdir, ignore_errors=True)
    return out


def _piece_offsets(pieces: list[dict]) -> list[tuple[float, float, float]]:
    """[(clip_start, clip_end, extra)] where extra is the cut padding added before this piece in the preview."""
    out, clip_t, extra = [], 0.0, 0.0
    for k, p in enumerate(pieces):
        d = p["end"] - p["start"]
        if k:
            extra += (p["start"] - p.get("cut_in", p["start"]))
        out.append((clip_t, clip_t + d, extra))
        extra += (p.get("cut_out", p["end"]) - p["end"])
        clip_t += d
    return out


def _to_preview_time(t: float, offsets: list[tuple[float, float, float]]) -> float:
    for a, b, extra in offsets:
        if t <= b + 1e-6:
            return t + extra
    return t + offsets[-1][2]
