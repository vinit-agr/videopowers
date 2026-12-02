"""Record a real product demo sharply with a headless browser (references/demo-capture.md): a 3200x2000 viewport
with the page zoomed 2x, a CDP screencast of every frame, a scripted session of typed questions, and a constant-rate video (--fps, default 30).
Needs playwright (with its Chromium: `uv run --with playwright playwright install chromium` once) and ffmpeg.
Usage: uv run --no-project --with playwright python demo_record.py URL QUESTIONS.json OUTDIR
         [--open-text "Ask a question"] [--frame-match /widget/] [--input textarea] [--encoder libx264]
QUESTIONS.json: [{"text": "Can I ...?", "wait": 14}, ...]  (wait = seconds to let the answer finish)
--open-text: the visible text of the button that opens the chat or product panel (clicked through the page's script)
--frame-match: part of the URL of the iframe that holds the input, if the widget lives in one
Writes OUTDIR/frames/*.jpg, OUTDIR/rec.json (frame times and step times) and OUTDIR/demo-2x.mp4.
Never type real personal data, and never submit a form that sends anything."""
import argparse, asyncio, base64, json, os, subprocess, time
from playwright.async_api import async_playwright

ap = argparse.ArgumentParser()
ap.add_argument("url"); ap.add_argument("questions"); ap.add_argument("out")
ap.add_argument("--open-text", default=None); ap.add_argument("--frame-match", default=None)
ap.add_argument("--input", default="textarea"); ap.add_argument("--encoder", default="libx264")
ap.add_argument("--zoom", type=float, default=2.0)
ap.add_argument("--fps", default="30", help="the recording's frame rate (default 30; demo_ramp.py retimes it to the cut's rate)")
a = ap.parse_args()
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
    json.dump({"steps": steps, "frames": frames}, open(f"{a.out}/rec.json", "w"), indent=0)
    with open(f"{a.out}/list.txt", "w") as f:  # variable frame times -> concat list with durations
        for i, (t, n) in enumerate(frames):
            d = (frames[i + 1][0] - t) if i + 1 < len(frames) else 0.5
            f.write(f"file 'frames/{n}'\nduration {max(d, 0.001):.4f}\n")
        f.write(f"file 'frames/{frames[-1][1]}'\n")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", "list.txt", "-vf", f"fps={a.fps},format=yuv420p",
                    "-c:v", a.encoder, "-b:v", "30M", "demo-2x.mp4"], cwd=a.out, check=True)
    print(len(frames), "frames;", steps)

asyncio.run(main())
