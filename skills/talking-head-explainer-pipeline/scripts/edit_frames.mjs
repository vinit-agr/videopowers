// Render exact frames of a Remotion composition by frame number: one bundle, one browser, a few tabs in parallel.
// Use the full-length edit composition: freezing frames inside a short "sheet" composition dropped every Sequence
// beyond the sheet's length. Run it from the Remotion project folder: @remotion/bundler and @remotion/renderer are
// loaded from that folder's node_modules (ES module imports would look next to this script instead).
// Usage: node <skill>/scripts/edit_frames.mjs OUTDIR FRAMES_JSON [--comp Edit] [--entry src/index.ts] [--scale 0.25] [--tabs 4]
// FRAMES_JSON: a JSON array of frame numbers. Writes OUTDIR/f0000.jpeg ... in the same order.
// Several agents rendering at once: give each its own TMPDIR, or one agent's cleanup deletes another's bundle.
import fs from "fs";
import path from "path";
import { createRequire } from "module";
import { pathToFileURL } from "url";

const project = process.cwd();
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
const args = process.argv.slice(2);
const [out, list] = args;
if (!out || !list) {
  console.error("usage: node edit_frames.mjs OUTDIR FRAMES_JSON [--comp Edit] [--entry src/index.ts] [--scale 0.25] [--tabs 4]");
  process.exit(2);
}
const { bundle } = await load("@remotion/bundler");
const { renderStill, selectComposition, openBrowser } = await load("@remotion/renderer");
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const comp = opt("comp", "Edit"), entry = opt("entry", "src/index.ts");
const scale = Number(opt("scale", "0.25")), tabs = Number(opt("tabs", "4"));
if (!fs.existsSync(path.resolve(entry))) {
  console.error(`entry file ${path.resolve(entry)} not found; pass --entry`);
  process.exit(2);
}
const frames = JSON.parse(fs.readFileSync(list, "utf8"));
fs.mkdirSync(out, { recursive: true });
const serveUrl = await bundle({ entryPoint: path.resolve(entry) });
const browser = await openBrowser("chrome");
const composition = await selectComposition({ serveUrl, id: comp, inputProps: {}, puppeteerInstance: browser });
let next = 0;
const worker = async () => {
  while (next < frames.length) {
    const i = next++;
    await renderStill({ serveUrl, composition, frame: frames[i], output: path.resolve(out, `f${String(i).padStart(4, "0")}.jpeg`),
      imageFormat: "jpeg", jpegQuality: 85, scale, puppeteerInstance: browser, inputProps: {} });
  }
};
await Promise.all(Array.from({ length: tabs }, worker));
await browser.close({ silent: true });
console.log("rendered", frames.length);
