"""Speaker cutout (alpha VP9 WebM) with a MODNet portrait-matting ONNX model. Runs on Mac, Linux and Windows.
Usage:
  uv run --no-project --with onnxruntime --with numpy --with pillow python matte_onnx.py IN.mp4 MODEL.onnx OUT.webm \
      [--w 1280 --h 720] [--mw 512 --mh 288] [--provider auto]
  (NVIDIA: --with onnxruntime-gpu instead of onnxruntime so CUDA is available)
--provider: default auto = CUDA when onnxruntime reports it available, CoreML on a Mac, else CPU; a named provider
  that onnxruntime does not offer falls back to CPU with a warning. The providers used are printed.
--w/--h: output size, the size of the footage it goes with. Preview cutout: the preview proxy size (1280x720 for 16:9).
  Final cutout for the 4K master: --w 3840 --h 2160 (slower to encode; run it as a background job).
--mw/--mh: the size the matting model runs at (default 512x288, 16:9; keep the source's aspect ratio, both multiples
  of 32). The matte is upscaled to --w/--h.
--start/--dur: cut out one window of the source only (seconds), e.g. a behind-head moment from the 4K master; the
  output then starts at --start (play it from frame 0 when that moment begins).
--cuts: a JSON list of jump-cut times in seconds (analysis/jumpcuts.json); the smoothing restarts on each cut so the
  previous head never lingers into the new shot.
Writes VP9 yuva420p at the source's frame rate (read with ffprobe; --fps overrides it, e.g. 30000/1001); the --cuts
  frame math uses the same rate. The matte gets a light temporal smoothing to stop edge flicker.
For a sharper hair edge at 4K, run the model at --mw 1024 --mh 576 on the short behind-head windows.
In a shell loop, every ffmpeg reads stdin unless told not to; this script passes -nostdin, and a loop around it should
feed `< /dev/null` too, or the loop stops after the first item.
Model: MODNet (https://github.com/ZHKKKe/MODNet), Apache-2.0 licence. Get the ONNX export from the MODNet project
or an ONNX copy on Hugging Face (search "modnet onnx"; Xenova/modnet, file onnx/model.onnx, Apache-2.0, works
unchanged, about 13 frames/s at 720p with CoreML); check the licence on the page you download from and list it in
CREDITS.md.
Exits non-zero with a message when ffmpeg fails, no frame was read, or the output's frame count differs."""
import argparse, json, os, subprocess, sys, time

ap = argparse.ArgumentParser()
ap.add_argument("src"); ap.add_argument("model"); ap.add_argument("dst")
ap.add_argument("--w", type=int, default=1280, help="output width (default 1280)")
ap.add_argument("--h", type=int, default=720, help="output height (default 720)")
ap.add_argument("--mw", type=int, default=512, help="matting width (default 512)")
ap.add_argument("--mh", type=int, default=288, help="matting height (default 288)")
ap.add_argument("--fps", default=None, help="output frame rate (default: the source's)"); ap.add_argument("--provider", default="auto", help="auto (default), or an onnxruntime execution provider name")
ap.add_argument("--bitrate", default=None, help="VP9 bitrate; default 2500k up to 1080p, 12M above")
ap.add_argument("--start", type=float, default=None, help="window start in seconds (default: whole file)")
ap.add_argument("--dur", type=float, default=None, help="window length in seconds")
ap.add_argument("--cuts", default=None, help="JSON list of jump-cut times (seconds) where the smoothing restarts")


def pick_providers(requested, available, plat=sys.platform):
    """The execution providers to ask onnxruntime for, best first, always ending with CPU; plus a warning or None.
    Only providers onnxruntime reports as available are picked."""
    cpu = "CPUExecutionProvider"
    if requested == "auto":
        for p in ["CUDAExecutionProvider"] + (["CoreMLExecutionProvider"] if plat == "darwin" else []):
            if p in available:
                return [p, cpu], None
        return [cpu], None
    if requested == cpu:
        return [cpu], None
    if requested in available:
        return [requested, cpu], None
    return [cpu], f"{requested} is not available in this onnxruntime ({', '.join(available)}): running on CPU"


def source_rate(path):
    r = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=r_frame_rate",
                        "-of", "csv=p=0", path], capture_output=True, text=True)
    rate = r.stdout.strip().split("\n")[0]
    if r.returncode != 0 or "/" not in rate or rate.endswith("/0"):
        sys.exit(f"could not read the frame rate of {path} with ffprobe; pass --fps")
    return rate


def main():
    a = ap.parse_args()
    for f in (a.src, a.model):
        if not os.path.isfile(f):
            sys.exit(f"{f} not found")
    import numpy as np
    import onnxruntime as ort
    from PIL import Image

    W, H, w, h = a.w, a.h, a.mw, a.mh
    so = ort.SessionOptions()
    prov, warn = pick_providers(a.provider, ort.get_available_providers())
    if warn:
        print("WARNING:", warn, file=sys.stderr)
    sess = ort.InferenceSession(a.model, so, providers=prov)
    inp = sess.get_inputs()[0].name
    print("providers:", sess.get_providers(), flush=True)

    br = a.bitrate or ("12M" if H > 1080 else "2500k")
    rate = a.fps or source_rate(a.src)
    num, _, den = rate.partition("/")
    fps = float(num) / float(den or 1)
    print("fps:", rate, flush=True)
    cut_frames = set()
    if a.cuts:
        raw = json.load(open(a.cuts))
        raw = raw.get("cuts_s", raw.get("cuts", [])) if isinstance(raw, dict) else raw
        cut_frames = {round((float(t) - (a.start or 0)) * fps) for t in raw}
    win = (["-ss", str(a.start)] if a.start is not None else []) + (["-t", str(a.dur)] if a.dur is not None else [])
    dec = subprocess.Popen(["ffmpeg", "-nostdin", "-v", "error", *win, "-i", a.src, "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-"], stdout=subprocess.PIPE)
    enc = subprocess.Popen(["ffmpeg", "-nostdin", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", f"{W}x{H}", "-r", rate, "-i", "-",
                            "-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p", "-b:v", br, "-deadline", "realtime", "-cpu-used", "8",
                            "-row-mt", "1", "-auto-alt-ref", "0", a.dst], stdin=subprocess.PIPE)
    prev, n, t0, size = None, 0, time.time(), W * H * 3
    while True:
        buf = dec.stdout.read(size)
        if len(buf) < size:
            break
        frame = np.frombuffer(buf, np.uint8).reshape(H, W, 3)
        small = np.asarray(Image.fromarray(frame).resize((w, h), Image.BILINEAR), np.float32)
        x = ((small / 255.0 - 0.5) / 0.5).transpose(2, 0, 1)[None]
        m = sess.run(None, {inp: x})[0][0, 0]
        m = np.asarray(Image.fromarray((np.clip(m, 0, 1) * 255).astype(np.uint8)).resize((W, H), Image.BILINEAR), np.float32) / 255.0
        m = np.clip((m - 0.12) / 0.76, 0, 1)            # tighten the soft edge
        prev = m if prev is None or n in cut_frames else 0.65 * m + 0.35 * prev  # light smoothing, restarted on each cut
        try:
            enc.stdin.write(np.dstack([frame, (prev * 255).astype(np.uint8)]).tobytes())
        except BrokenPipeError:
            break  # the encoder stopped; its exit code is reported below
        n += 1
        if n % 900 == 0:
            print(f"{n} frames, {n / (time.time() - t0):.1f} fps", flush=True)
    try:
        enc.stdin.close()
    except BrokenPipeError:
        pass
    dec.stdout.close()
    drc, erc = dec.wait(), enc.wait()
    if drc != 0 or erc != 0:
        sys.exit(f"ffmpeg failed: decoder exit {drc}, encoder exit {erc}")
    if n == 0:
        sys.exit(f"no frames read from {a.src} (check --start/--dur and the file)")
    r = subprocess.run(["ffprobe", "-v", "error", "-count_packets", "-select_streams", "v:0", "-show_entries",
                        "stream=nb_read_packets", "-of", "csv=p=0", a.dst], capture_output=True, text=True)
    got = r.stdout.strip()
    if got != str(n):
        sys.exit(f"{a.dst} has {got or 'no'} frames, expected {n}")
    print(f"done {n} frames at {rate} fps in {time.time() - t0:.0f}s -> {a.dst}")


if __name__ == "__main__":
    main()
