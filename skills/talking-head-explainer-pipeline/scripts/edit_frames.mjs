// Render exact frames of a Remotion composition: one bundle, one browser, a few tabs in parallel.
// Use the full-length edit composition: freezing frames inside a short "sheet" composition dropped every Sequence
// beyond the sheet's length. Run it from the Remotion project folder: @remotion/bundler and @remotion/renderer are
// loaded from that folder's node_modules (ES module imports would look next to this script instead).
// Usage: node <skill>/scripts/edit_frames.mjs OUTDIR LIST_JSON [--comp Edit] [--entry src/index.ts] [--scale 0.25]
//        [--tabs 4] [--seconds]
// LIST_JSON: a JSON array of frame numbers, or with --seconds of times in seconds, turned into frames with the
// composition's own frame rate (frame = floor(t * fps), so 29.97 never drifts), clamped to the composition.
// Writes OUTDIR/f000000.jpeg ... in the list's order, and OUTDIR/frames.json ({comp, fps, durationInFrames, frames}).
// Several agents rendering at once: give each its own TMPDIR, or one agent's cleanup deletes another's bundle.
import fs from "fs";
import path from "path";
import { createRequire } from "module";
import { pathToFileURL } from "url";

const USAGE = "usage: node edit_frames.mjs OUTDIR LIST_JSON [--comp Edit] [--entry src/index.ts] [--scale 0.25] "
  + "[--tabs 4] [--seconds]";
const usage = (why) => {
  if (why) console.error(why);
  console.error(USAGE);
  process.exit(2);
};

// Arguments first: a mistake is reported before anything heavy loads.
const given = {}, known = ["comp", "entry", "scale", "tabs"];
const pos = [];
let seconds = false;
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const k = argv[i];
  if (k === "-h" || k === "--help") usage();
  if (k === "--seconds") { seconds = true; continue; }
  if (k.startsWith("--")) {
    const name = k.slice(2);
    if (!known.includes(name)) usage(`unknown option ${k}`);
    const v = argv[i + 1];
    if (v === undefined || v.startsWith("--")) usage(`${k} needs a value`);
    given[name] = v;
    i++;
    continue;
  }
  pos.push(k);
}
if (pos.length !== 2) usage(pos.length ? "expected OUTDIR and LIST_JSON" : "");
const [out, list] = pos;
const opt = (k, d) => given[k] ?? d;
const comp = opt("comp", "Edit"), entry = opt("entry", "src/index.ts");
const scale = Number(opt("scale", "0.25")), tabs = Number(opt("tabs", "4"));
if (!(scale > 0)) usage(`--scale must be a number above 0, got ${given.scale}`);
if (!Number.isInteger(tabs) || tabs < 1) usage(`--tabs must be a whole number of 1 or more, got ${given.tabs}`);
let items;
try {
  items = JSON.parse(fs.readFileSync(list, "utf8"));
} catch (e) {
  usage(`cannot read ${list}: ${e.message}`);
}
if (!Array.isArray(items) || !items.length || items.some((x) => typeof x !== "number" || !Number.isFinite(x) || x < 0)) {
  usage(`${list} must be a non-empty JSON array of ${seconds ? "times in seconds" : "frame numbers"} (0 or more)`);
}
if (!seconds && items.some((x) => !Number.isInteger(x))) usage(`${list} has non-whole frame numbers: pass --seconds for times`);
const project = process.cwd();
if (!fs.existsSync(path.resolve(entry))) usage(`entry file ${path.resolve(entry)} not found; pass --entry`);

const req = createRequire(path.join(project, "package.json"));
const load = async (name) => {
  let file;
  try {
    file = req.resolve(name);
  } catch {
    console.error(`${name} is not installed in ${project}. Run this script from the Remotion project folder `
      + `(the one with package.json and node_modules), after npm install there.`);
    process.exit(3);
  }
  return import(pathToFileURL(file).href);
};
const { bundle } = await load("@remotion/bundler");
const { renderStill, selectComposition, openBrowser } = await load("@remotion/renderer");
fs.mkdirSync(out, { recursive: true });
const serveUrl = await bundle({ entryPoint: path.resolve(entry) });
const browser = await openBrowser("chrome");
const composition = await selectComposition({ serveUrl, id: comp, inputProps: {}, puppeteerInstance: browser });
const last = composition.durationInFrames - 1;
const frames = items.map((x) => Math.min(last, Math.max(0, seconds ? Math.floor(x * composition.fps + 1e-6) : x)));
console.log(`composition ${comp}: ${composition.fps} fps, ${composition.durationInFrames} frames`);
fs.writeFileSync(path.join(out, "frames.json"), JSON.stringify({ comp: comp, fps: composition.fps,
  durationInFrames: composition.durationInFrames, frames }));
let next = 0;
const worker = async () => {
  while (next < frames.length) {
    const i = next++;
    await renderStill({ serveUrl, composition, frame: frames[i], output: path.resolve(out, `f${String(i).padStart(6, "0")}.jpeg`),
      imageFormat: "jpeg", jpegQuality: 85, scale, puppeteerInstance: browser, inputProps: {} });
  }
};
await Promise.all(Array.from({ length: tabs }, worker));
await browser.close({ silent: true });
console.log("rendered", frames.length);
