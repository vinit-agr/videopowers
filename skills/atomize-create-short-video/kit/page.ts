/**
 * The maker's section of the finder's review page: SH/review/shorts.html (its own page, same plain look) and a
 * short block at the top of SH/review/index.html linking to it, between marker comments so it can be
 * re-added after the finder rebuilds its page. Every file the page shows is added to SH/review/files.json.
 */
import fs from "node:fs";
import path from "node:path";
import { readJson, writeJson, writeText } from "./util";

export type PageShort = {
  id: string;
  hook: string;
  video: string | null;
  videoKind: "final" | "draft" | "none";
  sheet: string | null;
  checks: { pass: boolean; errors: number; warnings: number; lines: string[] } | null;
  review: { verdict: string; score: number | string; notes: string } | null;
  post: string | null;
  srt: string | null;
  joins: string | null;
};

const esc = (v: unknown) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const START = "<!-- shorts-maker:start -->";
const END = "<!-- shorts-maker:end -->";

export function buildPage(sh: string, title: string, shorts: PageShort[], credits: string | null, status: string): string {
  const reviewDir = path.join(sh, "review");
  fs.mkdirSync(reviewDir, { recursive: true });
  const filesFile = path.join(reviewDir, "files.json");
  const files: Record<string, string> = readJson(filesFile, {} as Record<string, string>);
  const rel = (abs: string) => {
    const r = path.relative(sh, abs).split(path.sep).join("/");
    files[r] = abs;
    return `../${r}`;
  };
  const cards = shorts.map((s) => {
    const parts = [`<article class="clip" id="${esc(s.id)}">`,
      `<div class="head"><span class="cid">${esc(s.id)}</span><span class="meta">${esc(s.videoKind)}</span>` +
      (s.checks ? `<span class="badge ${s.checks.pass ? "ok" : "no"}">${s.checks.pass ? "checks pass" : `${s.checks.errors} check(s) fail`}</span>` : "") + "</div>"];
    parts.push(s.video ? `<video src="${esc(rel(s.video))}" controls playsinline preload="metadata"></video>` : '<div class="nopreview">Not rendered yet</div>');
    parts.push(`<p class="hook">${esc(s.hook)}</p>`);
    if (s.sheet) parts.push(`<details><summary>Stills</summary><img src="${esc(rel(s.sheet))}" alt="stills of ${esc(s.id)}" style="width:100%;border-radius:8px"></details>`);
    if (s.review) parts.push(`<p>Fresh review: ${esc(s.review.verdict)} (${esc(s.review.score)}). ${esc(s.review.notes)}</p>`);
    if (s.checks) parts.push(`<details><summary>Checks</summary><ul>${s.checks.lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul></details>`);
    if (s.post) parts.push(`<details><summary>Post text</summary><pre style="white-space:pre-wrap">${esc(fs.readFileSync(s.post, "utf8"))}</pre></details>`);
    const links = [s.srt ? `<a href="${esc(rel(s.srt))}">captions (SRT)</a>` : "", s.joins ? `<a href="${esc(rel(s.joins))}">listen to the joins</a>` : ""].filter(Boolean);
    if (links.length) parts.push(`<p>${links.join(" · ")}</p>`);
    parts.push("</article>");
    return parts.join("\n");
  }).join("\n");
  const creditsHtml = credits && fs.existsSync(credits) ? `<h2>Credits</h2><pre style="white-space:pre-wrap">${esc(fs.readFileSync(credits, "utf8"))}</pre>` : "";
  const css = finderCss(path.join(reviewDir, "index.html"));
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title><style>${css}</style></head><body><div class="wrap">
<h1>${esc(title)}</h1><p class="lede"><a href="index.html">Back to the clip review</a></p>
<p class="status ${status.startsWith("Ready") ? "ok" : "pending"}">${esc(status)}</p>
<nav>${shorts.map((s) => `<a href="#${esc(s.id)}">${esc(s.id)}</a>`).join("")}</nav>
${cards}
${creditsHtml}
</div></body></html>
`;
  const out = path.join(reviewDir, "shorts.html");
  writeText(out, html);
  files["review/shorts.html"] = out;
  writeJson(filesFile, files);
  linkFromIndex(path.join(reviewDir, "index.html"), shorts.length, status);
  return out;
}

function finderCss(index: string): string {
  if (fs.existsSync(index)) {
    const m = /<style>([\s\S]*?)<\/style>/.exec(fs.readFileSync(index, "utf8"));
    if (m) return m[1];
  }
  return "body{font:16px/1.5 system-ui,sans-serif;margin:0;background:#f5f5f4;color:#1f1f1f}.wrap{max-width:560px;margin:0 auto;padding:18px 14px 48px}" +
    "video{display:block;width:100%;max-width:300px;margin:10px auto;border-radius:10px;background:#000;aspect-ratio:9/16}.clip{background:#fff;border:1px solid #e2dfdb;border-radius:12px;padding:12px 14px;margin-top:12px}" +
    ".badge{font-size:.75rem;font-weight:700;border-radius:999px;padding:2px 8px}.ok{color:#2f7d4f}.no{color:#b4483f}nav a{margin-right:6px}";
}

/** Add (or refresh) the block in the finder's page that links to the shorts page. */
export function linkFromIndex(index: string, n: number, status: string): void {
  if (!fs.existsSync(index)) return;
  let html = fs.readFileSync(index, "utf8");
  const block = `${START}<div class="howto"><p><b>Finished shorts.</b> ${n} short(s): ${esc(status)} <a href="shorts.html">Open the shorts page</a>.</p></div>${END}`;
  if (html.includes(START)) html = html.replace(new RegExp(`${START}[\\s\\S]*?${END}`), block);
  else if (html.includes("<nav>")) html = html.replace("<nav>", `${block}\n<nav>`);
  else html = html.replace("</body>", `${block}\n</body>`);
  fs.writeFileSync(index, html);
}
