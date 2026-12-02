// Renders many stills with one bundle and one browser (much faster than one CLI call per still).
// Usage: node scripts/stills.mjs <job.json>
// job: {"entry": "src/entries/x.ts", "stills": [{"comp": "short-C01", "frame": 12, "out": "/abs/x.png", "props": {...}, "scale": 0.5}]}
// entry (optional, relative to the studio): the toolkit's entry with only the shorts in this job; else src/index.ts.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bundle } from "@remotion/bundler";
import { openBrowser, renderStill, selectComposition } from "@remotion/renderer";

const job = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
// fileURLToPath, never URL.pathname: that keeps %20 for spaces and a leading slash before a Windows drive;
const serveUrl = await bundle({
  entryPoint: path.join(root, job.entry ?? "src/index.ts"), publicDir: path.join(root, "public"),
  // the toolkit's private temp folder for this render, removed after it
  ...(process.env.REMOTION_BUNDLE_DIR ? { outDir: path.join(process.env.REMOTION_BUNDLE_DIR, "bundle") } : {}),
});
const browser = await openBrowser("chrome");
const seen = new Map();
try {
  for (const s of job.stills) {
    const key = `${s.comp}|${JSON.stringify(s.props ?? {})}`;
    let comp = seen.get(key);
    if (!comp) {
      comp = await selectComposition({ serveUrl, id: s.comp, inputProps: s.props ?? {}, puppeteerInstance: browser, logLevel: "error" });
      seen.set(key, comp);
    }
    fs.mkdirSync(path.dirname(s.out), { recursive: true });
    await renderStill({
      composition: comp, serveUrl, output: s.out, frame: Math.min(s.frame, comp.durationInFrames - 1),
      inputProps: s.props ?? {}, scale: s.scale ?? 1, imageFormat: s.out.endsWith(".png") ? "png" : "jpeg",
      puppeteerInstance: browser, logLevel: "error", overwrite: true,
    });
    process.stdout.write(`still ${s.out}\n`);
  }
} finally {
  await browser.close({ silent: true });
}
