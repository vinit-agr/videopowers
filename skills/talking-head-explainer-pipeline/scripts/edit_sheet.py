"""Review sheets from the real edit: three exact frames per beat (landing, mid-build, settled), each labelled with its
time, beat id and the words spoken at that moment (references/motion.md, section 12). Clips get one frame.
Needs node (runs edit_frames.mjs in the Remotion project) and pillow.
Usage: uv run --no-project --with pillow python edit_sheet.py NAME FROM TO --beats beats.json --motion <project>/motion
       [--captions captions.json] [--comp Edit] [--fps 30] [--entry src/index.ts] [--out plan/stills/sheets]
--fps: the composition's frame rate (29.97 is fine).
beats.json: [{"id", "s", "e", "kind"}] in output seconds (kind "clip" or "card" optional; cards are skipped).
captions.json: [{"s", "e", "text"}] in output seconds (the sentences, shifted to output time if clips were inserted).
Writes OUT/NAME-1.jpg, NAME-2.jpg ... (18 frames per sheet). Save a viewing copy under a new name each time: image
viewers can cache an older file at the same path."""
import argparse, json, os, subprocess, glob, time
from PIL import Image, ImageDraw, ImageFont

ap = argparse.ArgumentParser()
ap.add_argument("name"); ap.add_argument("start", type=float); ap.add_argument("end", type=float)
ap.add_argument("--beats", required=True); ap.add_argument("--motion", required=True)
ap.add_argument("--captions"); ap.add_argument("--comp", default="Edit"); ap.add_argument("--fps", type=float, default=30.0)
ap.add_argument("--out", default="plan/stills/sheets"); ap.add_argument("--scale", default="0.25")
ap.add_argument("--entry", default="src/index.ts")
a = ap.parse_args()
here = os.path.dirname(os.path.abspath(__file__))
beats = [b for b in json.load(open(a.beats)) if a.start <= b["s"] < a.end and b.get("kind") != "card"]
caps = json.load(open(a.captions)) if a.captions else []
shots = []
for b in beats:
    d = b["e"] - b["s"]
    ts = [b["s"] + d * 0.5] if b.get("kind") == "clip" else [b["s"] + min(0.7, d * 0.25), b["s"] + d * 0.55, b["e"] - 0.12]
    for k, t in enumerate(ts):
        shots.append((t, b["id"], ["landing", "mid-build", "settled"][k] if len(ts) == 3 else ""))
tmp = os.path.abspath(f".sheet-{a.name}")
os.makedirs(tmp, exist_ok=True)
for f in glob.glob(f"{tmp}/*.jpeg"):
    os.remove(f)
json.dump([round(t * a.fps) for t, *_ in shots], open(f"{tmp}/list.json", "w"))
subprocess.run(["node", os.path.join(here, "edit_frames.mjs"), tmp, f"{tmp}/list.json", "--comp", a.comp, "--entry", a.entry, "--scale", a.scale],
               cwd=a.motion, check=True)
spoken = lambda t: next((c["text"] for c in caps if c["s"] - 0.2 <= t <= c["e"] + 0.3), "")
try:
    fb = ImageFont.truetype("DejaVuSans.ttf", 21); fn = ImageFont.truetype("DejaVuSans.ttf", 19)
except OSError:
    fb = fn = ImageFont.load_default()
cells = []
for fr, (t, i, stage) in zip(sorted(glob.glob(f"{tmp}/*.jpeg")), shots):
    im = Image.open(fr).convert("RGB"); w, h = im.size
    c = Image.new("RGB", (w, h + 66), (20, 14, 40)); c.paste(im, (0, 0)); d = ImageDraw.Draw(c)
    d.text((8, h + 6), f"{int(t // 60)}:{t % 60:04.1f}   {i}   {stage}", font=fb, fill=(170, 240, 150))
    d.text((8, h + 36), spoken(t)[:78], font=fn, fill=(255, 255, 255))
    cells.append(c)
os.makedirs(a.out, exist_ok=True)
for f in glob.glob(f"{a.out}/{a.name}-*.jpg"):
    os.remove(f)
per, cols, stamp = 18, 3, int(time.time())
for p in range(0, len(cells), per):
    ch = cells[p:p + per]; w, h = ch[0].size; rows = (len(ch) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * w + (cols + 1) * 8, rows * h + (rows + 1) * 8), (10, 8, 24))
    for j, c in enumerate(ch):
        sheet.paste(c, (8 + (j % cols) * (w + 8), 8 + (j // cols) * (h + 8)))
    sheet.save(f"{a.out}/{a.name}-{p // per + 1}.jpg", quality=88)
    sheet.save(f"{a.out}/view-{a.name}-{p // per + 1}-{stamp}.jpg", quality=80)
print(len(cells), "frames ->", sorted(glob.glob(f"{a.out}/{a.name}-*.jpg")))
