"""Record a real product demo sharply with a headless browser (references/demo-capture.md): a 3200x2000 viewport
with the page zoomed 2x, a CDP screencast of every frame, a scripted session of typed questions, and a constant-rate video (--fps, default 30).
Needs playwright (with its Chromium: `uv run --with playwright playwright install chromium` once) and ffmpeg.
Usage: uv run --no-project --with playwright python demo_record.py URL QUESTIONS.json OUTDIR
         [--open-text "Ask a question"] [--frame-match /widget/] [--input textarea] [--encoder auto]
QUESTIONS.json: [{"text": "Can I ...?", "wait": 14}, ...]  (wait = seconds to let the answer finish)
--open-text: the visible text of the button that opens the chat or product panel (clicked through the page's script)
--frame-match: part of the URL of the iframe that holds the input, if the widget lives in one
--encoder: default auto, the H.264 encoder env_check.py recommends for this machine (any ffmpeg encoder name works).
Writes OUTDIR/frames/*.jpg, OUTDIR/rec.json (frame times and step times) and OUTDIR/demo-2x.mp4. All times in
rec.json are seconds from the first screencast frame, which is the video's first frame, so a step time is where that
step sits in demo-2x.mp4 (a step before the first frame has a negative time).
Never type real personal data, and never submit a form that sends anything."""
import argparse, asyncio, base64, importlib.util, json, os, subprocess, sys, time
from playwright.async_api import async_playwright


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


def rebase(steps, frames):
    """Step and frame times measured from the first frame (the video's time 0) instead of the screencast start."""
    if not frames:
        return None, None
    f0 = frames[0][0]
    return ([(n, round(t - f0, 2)) for n, t in steps], [(round(t - f0, 3), n) for t, n in frames])

ap = argparse.ArgumentParser()
ap.add_argument("url"); ap.add_argument("questions"); ap.add_argument("out")
ap.add_argument("--open-text", default=None); ap.add_argument("--frame-match", default=None)
ap.add_argument("--input", default="textarea"); ap.add_argument("--encoder", default="auto")
ap.add_argument("--zoom", type=float, default=2.0)
ap.add_argument("--fps", default="30", help="the recording's frame rate (default 30; demo_ramp.py retimes it to the cut's rate)")
a = ap.parse_args()
encoder = resolve_encoder(a.encoder)
qs = json.load(open(a.questions))
os.makedirs(f"{a.out}/frames", exist_ok=True)
steps, frames = [], []


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={"width": int(1600 * a.zoom), "height": int(1000 * a.zoom)}, device_scale_factor=1)
        pg = await ctx.new_page()
        await pg.goto(a.url, wait_until="load", timeout=90000)
        await pg.wait_for_timeout(4000)
        await pg.evaluate(f"document.documentElement.style.zoom='{a.zoom}'")
        await pg.wait_for_timeout(2500)
        cdp = await ctx.new_cdp_session(pg)
        t0 = time.time()

        def on_frame(ev):
            fn = f"{a.out}/frames/f{len(frames):05d}.jpg"
            open(fn, "wb").write(base64.b64decode(ev["data"]))
            frames.append((round(time.time() - t0, 3), os.path.basename(fn)))
            asyncio.ensure_future(cdp.send("Page.screencastFrameAck", {"sessionId": ev["sessionId"]}))
        cdp.on("Page.screencastFrame", on_frame)
        await cdp.send("Page.startScreencast", {"format": "jpeg", "quality": 92, "maxWidth": int(1600 * a.zoom),
                                                "maxHeight": int(1000 * a.zoom), "everyNthFrame": 1})
        mark = lambda n: steps.append((n, round(time.time() - t0, 2)))
        await pg.wait_for_timeout(1500)
        if a.open_text:
            mark("open")
            await pg.evaluate("t => [...document.querySelectorAll('button,a')].find(b => b.innerText.trim() === t).click()", a.open_text)
        target = pg
        for _ in range(140):  # widgets can take a while; poll for the input instead of a fixed wait
            cands = [f for f in pg.frames if not a.frame_match or a.frame_match in f.url]
            ok = [f for f in cands if await f.locator(a.input).count()]
            if ok:
                target = ok[0]; break
            await pg.wait_for_timeout(500)
        box = target.locator(a.input).first
        for q in qs:
            mark("type:" + q["text"])
            await box.evaluate("e => e.focus()")
            await pg.keyboard.type(q["text"], delay=55)
            mark("send:" + q["text"])
            await pg.keyboard.press("Enter")
            await pg.wait_for_timeout(int(q.get("wait", 14) * 1000))
        mark("end")
        await cdp.send("Page.stopScreencast")
        await b.close()
    st, fr = rebase(steps, frames)
    if not fr:
        sys.exit("no screencast frame arrived: the page never painted (check the URL, or raise the waits)")
    json.dump({"steps": st, "frames": fr}, open(f"{a.out}/rec.json", "w"), indent=0)
    with open(f"{a.out}/list.txt", "w") as f:  # variable frame times -> concat list with durations
        for i, (t, n) in enumerate(fr):
            d = (fr[i + 1][0] - t) if i + 1 < len(fr) else 0.5
            f.write(f"file 'frames/{n}'\nduration {max(d, 0.001):.4f}\n")
        f.write(f"file 'frames/{fr[-1][1]}'\n")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", "list.txt", "-vf", f"fps={a.fps},format=yuv420p",
                    "-c:v", encoder, "-b:v", "30M", "demo-2x.mp4"], cwd=a.out, check=True)
    print(len(fr), "frames;", st)

asyncio.run(main())
