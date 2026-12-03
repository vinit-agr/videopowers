"""Review sheets from the real edit: three exact frames per beat (landing, mid-build, settled), each labelled with its
time, beat id and the words spoken at that moment (references/motion.md, section 12). Clips get one frame.
Needs node (runs edit_frames.mjs in the Remotion project) and pillow.
Usage: uv run --no-project --with pillow python edit_sheet.py NAME FROM TO --beats plan/beats.json
       --motion <project>/motion --comp <Video>-vN-Preview [--captions captions.json] [--entry src/index.ts]
       [--out plan/storyboard] [--fps 30000/1001]
--comp (required): the full-length composition to take frames from. Times become frames with the composition's own
  frame rate (read by edit_frames.mjs), so a 29.97 edit never drifts. --fps overrides that rate (a fraction such as
  30000/1001 or a decimal); leave it out normally.
beats.json: [{"id", "s", "e", "kind"}] in output seconds (kind "clip", "card" or "beat"; cards are skipped). Every
  frame is taken inside its beat, also for very short beats.
captions.json: [{"s", "e", "text"}] in output seconds (the sentences, shifted to output time if clips were inserted).
Writes OUT/NAME-1.jpg, NAME-2.jpg ... (18 frames per sheet), replacing the earlier NAME-*.jpg only once the new frames
are rendered. Exits non-zero, leaving the old sheets alone, when FROM-TO holds no beat to show. Save a viewing copy
under a new name each time: image viewers can cache an older file at the same path."""
import argparse, glob, json, math, os, re, subprocess, sys, time
from fractions import Fraction


def rate(text):
    try:
        f = Fraction(text)
    except (ValueError, ZeroDivisionError):
        raise argparse.ArgumentTypeError(f"not a frame rate: {text} (use 30, 29.97 or 30000/1001)")
    if f <= 0:
        raise argparse.ArgumentTypeError("the frame rate must be above 0")
    return f


def shot_times(beat):
    """(time, stage) pairs inside the beat [s, e): one for a clip, else landing, mid-build and settled."""
    s, e = float(beat["s"]), float(beat["e"])
    d = max(e - s, 0.0)
    if beat.get("kind") == "clip" or d <= 0:
        return [(s + d * 0.5, "")]
    return [(s + min(0.7, d * 0.25), "landing"), (s + d * 0.55, "mid-build"), (e - min(0.12, d * 0.2), "settled")]


def frame_of(t, fps):
    """The frame on screen at time t (floor), as edit_frames.mjs --seconds computes it."""
    return math.floor(t * fps + Fraction(1, 10**6))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("name"); ap.add_argument("start", type=float); ap.add_argument("end", type=float)
    ap.add_argument("--beats", required=True); ap.add_argument("--motion", required=True)
    ap.add_argument("--comp", required=True, help="the full-length composition, e.g. <Video>-vN-Preview")
    ap.add_argument("--captions"); ap.add_argument("--fps", type=rate, default=None,
                                                   help="override the composition's frame rate (e.g. 30000/1001)")
    ap.add_argument("--out", default="plan/storyboard"); ap.add_argument("--scale", default="0.25")
    ap.add_argument("--entry", default="src/index.ts")
    a = ap.parse_args()
    here = os.path.dirname(os.path.abspath(__file__))
    beats = [b for b in json.load(open(a.beats)) if a.start <= b["s"] < a.end and b.get("kind") != "card"]
    if not beats:
        sys.exit(f"no beats to show between {a.start:g} and {a.end:g} s in {a.beats} (cards are skipped); "
                 "the existing sheets are left as they are")
    caps = json.load(open(a.captions)) if a.captions else []
    shots = [(t, b["id"], stage) for b in beats for t, stage in shot_times(b)]

    from PIL import Image, ImageDraw, ImageFont
    tmp = os.path.abspath(f".sheet-{a.name}")
    os.makedirs(tmp, exist_ok=True)
    for f in glob.glob(f"{tmp}/*.jpeg"):
        os.remove(f)
    if a.fps:
        items, mode = [frame_of(t, a.fps) for t, *_ in shots], []
    else:
        items, mode = [t for t, *_ in shots], ["--seconds"]
    json.dump(items, open(f"{tmp}/list.json", "w"))
    subprocess.run(["node", os.path.join(here, "edit_frames.mjs"), tmp, f"{tmp}/list.json", "--comp", a.comp,
                    "--entry", a.entry, "--scale", a.scale, *mode], cwd=a.motion, check=True)
    files = [f"{tmp}/f{i:06d}.jpeg" for i in range(len(shots))]
    missing = [f for f in files if not os.path.isfile(f)]
    if missing:
        sys.exit(f"edit_frames.mjs left out {len(missing)} of {len(files)} frames (first: {missing[0]}); "
                 "the existing sheets are left as they are")
    spoken = lambda t: next((c["text"] for c in caps if c["s"] - 0.2 <= t <= c["e"] + 0.3), "")
    try:
        fb = ImageFont.truetype("DejaVuSans.ttf", 21); fn = ImageFont.truetype("DejaVuSans.ttf", 19)
    except OSError:
        fb = fn = ImageFont.load_default()
    cells = []
    for fr, (t, i, stage) in zip(files, shots):
        im = Image.open(fr).convert("RGB"); w, h = im.size
        c = Image.new("RGB", (w, h + 66), (20, 14, 40)); c.paste(im, (0, 0)); d = ImageDraw.Draw(c)
        d.text((8, h + 6), f"{int(t // 60)}:{t % 60:04.1f}   {i}   {stage}", font=fb, fill=(170, 240, 150))
        d.text((8, h + 36), spoken(t)[:78], font=fn, fill=(255, 255, 255))
        cells.append(c)
    os.makedirs(a.out, exist_ok=True)
    pat = re.compile(re.escape(a.name) + r"-\d+\.jpg$")
    for f in glob.glob(f"{glob.escape(a.out)}/{glob.escape(a.name)}-*.jpg"):
        if pat.search(os.path.basename(f)):
            os.remove(f)
    per, cols, stamp, written = 18, 3, int(time.time()), []
    for p in range(0, len(cells), per):
        ch = cells[p:p + per]; w, h = ch[0].size; rows = (len(ch) + cols - 1) // cols
        sheet = Image.new("RGB", (cols * w + (cols + 1) * 8, rows * h + (rows + 1) * 8), (10, 8, 24))
        for j, c in enumerate(ch):
            sheet.paste(c, (8 + (j % cols) * (w + 8), 8 + (j // cols) * (h + 8)))
        out = f"{a.out}/{a.name}-{p // per + 1}.jpg"
        sheet.save(out, quality=88)
        sheet.save(f"{a.out}/view-{a.name}-{p // per + 1}-{stamp}.jpg", quality=80)
        written.append(out)
    print(len(cells), "frames ->", written)


if __name__ == "__main__":
    main()
