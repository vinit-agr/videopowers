/**
 * ffmpeg work: probing, the H.264 encoder this ffmpeg has, loudness (two-pass loudnorm, EBU R128 measure),
 * black and silence detection, contact sheets and the joins-only listening file.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { must, run, which } from "./util";

export function needTools(): string[] {
  return ["ffmpeg", "ffprobe"].filter((t) => !which(t));
}

export type Probe = { duration: number; width: number; height: number; fps: number; audio: boolean; codec?: string };

export function probe(file: string): Probe {
  const r = must("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,codec_name,width,height,r_frame_rate", "-show_entries",
    "format=duration", "-of", "json", file]);
  const d = JSON.parse(r.stdout);
  const v = (d.streams || []).find((s: any) => s.codec_type === "video") || {};
  const [n, den] = String(v.r_frame_rate || "30/1").split("/").map(Number);
  return {
    duration: Number(d.format?.duration || 0),
    width: Number(v.width || 0),
    height: Number(v.height || 0),
    fps: den ? Math.round((n / den) * 1000) / 1000 : 30,
    audio: (d.streams || []).some((s: any) => s.codec_type === "audio"),
    codec: String(v.codec_name || ""),
  };
}

let ENCODER: string | null = null;

/** The H.264 encoders tried, in order: libx264, then the hardware ones (Mac, NVIDIA, Intel), then libopenh264. */
export const H264_ENCODERS = ["libx264", "h264_videotoolbox", "h264_nvenc", "h264_qsv", "libopenh264"] as const;

/** The first H.264 encoder in `names` (ffmpeg -encoders), or null. Never another codec. Pure: tested. */
export function pickEncoder(names: Set<string>): string | null {
  return H264_ENCODERS.find((e) => names.has(e)) ?? null;
}

/** The arguments for one H.264 encoder at a quality. Pure: tested. */
export function encoderArgs(enc: string, quality: "master" | "draft" | "sheet"): string[] {
  const rate = quality === "master" ? "40M" : quality === "draft" ? "6M" : "2M";
  // the cut is an intermediate: near-transparent quality (crf 12, a slower preset) so the render loses nothing visible
  if (enc === "libx264") return quality === "master" ? ["-c:v", "libx264", "-preset", "medium", "-crf", "12"] : ["-c:v", "libx264", "-preset", "veryfast", "-crf", "23"];
  if (enc === "h264_nvenc") return ["-c:v", "h264_nvenc", "-preset", "p5", "-b:v", rate, "-pix_fmt", "yuv420p"];
  // QSV takes nv12 frames from memory and uploads them itself
  if (enc === "h264_qsv") return ["-c:v", "h264_qsv", "-b:v", rate, "-pix_fmt", "nv12"];
  return ["-c:v", enc, "-b:v", rate, "-pix_fmt", "yuv420p"];
}

/** H.264 encoder arguments: libx264 when this ffmpeg has it, else a hardware H.264 encoder, else libopenh264; stops when there is none. */
export function h264(quality: "master" | "draft" | "sheet"): string[] {
  if (!ENCODER) {
    const r = run("ffmpeg", ["-hide_banner", "-encoders"]);
    const names = new Set(r.stdout.split("\n").filter((l) => l.startsWith(" V")).map((l) => l.trim().split(/\s+/)[1]));
    ENCODER = pickEncoder(names);
    if (!ENCODER) {
      throw new Error(`this ffmpeg has no H.264 encoder (tried ${H264_ENCODERS.join(", ")}): install an ffmpeg built with libx264 (most package managers' ffmpeg has it)`);
    }
  }
  return encoderArgs(ENCODER, quality);
}

export function encoderName(): string {
  h264("draft");
  return ENCODER!;
}

export type Loudness = { i: number; tp: number; lra: number; thresh: number; offset: number };

/** First loudnorm pass: what the file measures now. */
export function measureLoudnorm(file: string, lufs: number, tp: number): Loudness {
  const r = run("ffmpeg", ["-hide_banner", "-nostats", "-i", file, "-vn", "-af",
    `loudnorm=I=${lufs}:TP=${tp}:LRA=11:print_format=json`, "-f", "null", "-"]);
  const m = /\{[^{}]*"input_i"[^{}]*\}/s.exec(r.stderr);
  if (!m) throw new Error(`loudnorm measure failed for ${file}`);
  const j = JSON.parse(m[0]);
  return { i: Number(j.input_i), tp: Number(j.input_tp), lra: Number(j.input_lra), thresh: Number(j.input_thresh), offset: Number(j.target_offset) };
}

/** Two-pass loudness normalisation; the picture is copied untouched. */
export function normalizeLoudness(input: string, output: string, lufs: number, tp: number): void {
  const m = measureLoudnorm(input, lufs, tp);
  const tmp = `${output}.part${path.extname(output)}`;
  // aim a little under the peak ceiling: AAC encoding can add a few tenths of a dB of true peak
  const ceiling = tp - 0.5;
  must("ffmpeg", ["-y", "-v", "error", "-i", input, "-map", "0:v:0?", "-map", "0:a:0", "-c:v", "copy", "-af",
    `loudnorm=I=${lufs}:TP=${ceiling}:LRA=11:measured_I=${m.i}:measured_TP=${m.tp}:measured_LRA=${m.lra}:` +
    `measured_thresh=${m.thresh}:offset=${m.offset}:linear=true,aresample=48000`, "-c:a", "aac", "-b:a", "256k",
    "-movflags", "+faststart", tmp]);
  fs.renameSync(tmp, output);
}

/** EBU R128 integrated loudness and true peak, as a player measures them. */
export function measureR128(file: string): { lufs: number; truePeak: number } {
  const r = run("ffmpeg", ["-hide_banner", "-nostats", "-i", file, "-vn", "-af", "ebur128=peak=true", "-f", "null", "-"]);
  const sum = r.stderr.slice(r.stderr.lastIndexOf("Summary:"));
  const i = /I:\s+(-?[\d.]+|-inf)\s+LUFS/.exec(sum);
  const p = /Peak:\s+(-?[\d.]+|-inf)\s+dBFS/.exec(sum);
  const num = (x: RegExpExecArray | null) => (x && x[1] !== "-inf" ? Number(x[1]) : -Infinity);
  return { lufs: num(i), truePeak: num(p) };
}

/**
 * The loudness of a sound file (or a stretch of it, from `from` for `dur` seconds): integrated (LUFS), the
 * loudest momentary (400 ms) value, and the true peak. Short sounds (a sound effect) are judged by the momentary
 * value, a music track by the integrated one. -Infinity where ffmpeg measures nothing.
 */
export function loudnessStats(file: string, from = 0, dur = 0): { integrated: number; momentaryMax: number; truePeak: number } {
  const args = ["-hide_banner", "-nostats", ...(from > 0 ? ["-ss", from.toFixed(3)] : []), ...(dur > 0 ? ["-t", dur.toFixed(3)] : []),
    // pad with silence so a sound shorter than the 400 ms momentary window is still measured (a short click or air)
    "-i", file, "-vn", "-af", "apad=pad_dur=0.6,ebur128=peak=true", "-f", "null", "-"];
  const r = run("ffmpeg", args);
  const sum = r.stderr.slice(r.stderr.lastIndexOf("Summary:"));
  const i = /I:\s+(-?[\d.]+|-inf)\s+LUFS/.exec(sum);
  const p = /Peak:\s+(-?[\d.]+|-inf)\s+dBFS/.exec(sum);
  const num = (x: RegExpExecArray | null) => (x && x[1] !== "-inf" ? Number(x[1]) : -Infinity);
  let mMax = -Infinity;
  for (const m of r.stderr.matchAll(/\bM:\s*(-?[\d.]+)/g)) mMax = Math.max(mMax, Number(m[1]));
  return { integrated: num(i), momentaryMax: mMax > -70 ? mMax : -Infinity, truePeak: num(p) };
}

/** A rough loudness weighting (as the ear and the LUFS meter hear it: less low end, a little more presence), for level comparisons. */
export const EAR_WEIGHT = "highpass=f=80:poles=2,treble=g=4:f=1500";

export type Span = { from: number; to: number };

export function blackSpans(file: string, minSec = 0.2): Span[] {
  const r = run("ffmpeg", ["-hide_banner", "-nostats", "-i", file, "-vf", `blackdetect=d=${minSec}:pic_th=0.94:pix_th=0.08`, "-an", "-f", "null", "-"]);
  return [...r.stderr.matchAll(/black_start:([\d.]+)\s+black_end:([\d.]+)/g)].map((m) => ({ from: Number(m[1]), to: Number(m[2]) }));
}

export function silenceSpans(file: string, minSec = 1.0, db = -45): Span[] {
  const r = run("ffmpeg", ["-hide_banner", "-nostats", "-i", file, "-vn", "-af", `silencedetect=n=${db}dB:d=${minSec}`, "-f", "null", "-"]);
  const starts = [...r.stderr.matchAll(/silence_start:\s*(-?[\d.]+)/g)].map((m) => Number(m[1]));
  const ends = [...r.stderr.matchAll(/silence_end:\s*([\d.]+)/g)].map((m) => Number(m[1]));
  return starts.map((s, k) => ({ from: Math.max(0, s), to: ends[k] ?? Infinity }));
}

export function freezeSpans(file: string, minSec = 2.0): Span[] {
  const r = run("ffmpeg", ["-hide_banner", "-nostats", "-i", file, "-vf", `freezedetect=n=0.002:d=${minSec}`, "-an", "-f", "null", "-"]);
  const starts = [...r.stderr.matchAll(/freeze_start:\s*([\d.]+)/g)].map((m) => Number(m[1]));
  const ends = [...r.stderr.matchAll(/freeze_end:\s*([\d.]+)/g)].map((m) => Number(m[1]));
  return starts.map((s, k) => ({ from: s, to: ends[k] ?? Infinity }));
}

const FONTS = [
  "/System/Library/Fonts/Supplemental/Arial Bold.ttf",
  "/System/Library/Fonts/Supplemental/Arial.ttf",
  "/Library/Fonts/Arial.ttf",
  "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
  "/usr/share/fonts/TTF/DejaVuSans-Bold.ttf",
  "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
  "C:/Windows/Fonts/arialbd.ttf",
];

export function findFont(): string | null {
  const env = process.env.SHORTS_FONT;
  if (env && fs.existsSync(env)) return env;
  return FONTS.find((f) => fs.existsSync(f)) ?? null;
}

const fq = (p: string) => `'${p.replace(/\\/g, "/").replace(/:/g, "\\:").replace(/'/g, "\\'")}'`;

/**
 * A contact sheet: images in a grid, each labelled below with its text. Tool chrome, plain on purpose.
 * Every image is scaled to `w` x `h`.
 */
export function contactSheet(items: { file: string; label: string }[], out: string, cols = 4, w = 270, h = 480): void {
  if (!items.length) throw new Error("contact sheet: no images");
  const font = findFont();
  const dir = `${out}.labels`;
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const args = ["-y", "-v", "error"];
  for (const it of items) args.push("-i", it.file);
  const rows = Math.ceil(items.length / cols);
  const parts: string[] = [];
  items.forEach((it, k) => {
    const tf = path.join(dir, `l${k}.txt`);
    fs.writeFileSync(tf, it.label.slice(0, 60));
    const ff = font ? `fontfile=${fq(font)}:` : "";
    parts.push(`[${k}:v]scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:color=black,` +
      `pad=${w}:${h + 34}:0:0:color=0x202020,drawtext=${ff}textfile=${fq(tf)}:expansion=none:fontsize=17:fontcolor=white:` +
      `x=8:y=${h + 8},setsar=1[t${k}]`);
  });
  for (let k = items.length; k < rows * cols; k++) parts.push(`color=c=0x202020:s=${w}x${h + 34}:d=1,setsar=1[t${k}]`);
  const inputs = Array.from({ length: rows * cols }, (_, k) => `[t${k}]`).join("");
  const layout = Array.from({ length: rows * cols }, (_, k) => `${(k % cols) * w}_${Math.floor(k / cols) * (h + 34)}`).join("|");
  parts.push(`${inputs}xstack=inputs=${rows * cols}:layout=${layout}:fill=0x202020[out]`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  must("ffmpeg", [...args, "-filter_complex", parts.join(";"), "-map", "[out]", "-frames:v", "1", "-q:v", "3", out]);
  fs.rmSync(dir, { recursive: true, force: true });
}

/** Frames sampled evenly from a video into a contact sheet (for the reviewer and the black-frame eye check). */
export function videoSheet(video: string, out: string, n = 16, cols = 4): void {
  const p = probe(video);
  const tmp = `${out}.frames`;
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.mkdirSync(tmp, { recursive: true });
  const items: { file: string; label: string }[] = [];
  for (let k = 0; k < n; k++) {
    const t = ((k + 0.5) / n) * p.duration;
    const f = path.join(tmp, `f${String(k).padStart(2, "0")}.jpg`);
    must("ffmpeg", ["-y", "-v", "error", "-ss", t.toFixed(3), "-i", video, "-frames:v", "1", "-q:v", "4", f]);
    items.push({ file: f, label: `${t.toFixed(1)} s` });
  }
  contactSheet(items, out, cols);
  fs.rmSync(tmp, { recursive: true, force: true });
}

/**
 * A joins-only listening file: about `pad` seconds either side of every join, back to back, with a short beep
 * between them, so a person can hear every join in a few seconds.
 */
export function joinsAudio(cut: string, joinsSec: number[], out: string, pad = 1.2): void {
  if (!joinsSec.length) return;
  const args = ["-y", "-v", "error"];
  const parts: string[] = [];
  const dur = probe(cut).duration;
  joinsSec.forEach((t, k) => {
    const a = Math.max(0, t - pad);
    const b = Math.min(dur, t + pad);
    args.push("-ss", a.toFixed(3), "-t", (b - a).toFixed(3), "-i", cut);
    parts.push(`[${k}:a]aresample=48000,aformat=channel_layouts=stereo,asetpts=PTS-STARTPTS[j${k}]`);
  });
  const n = joinsSec.length;
  const beep = `sine=frequency=1000:duration=0.12:sample_rate=48000,volume=0.15,aformat=channel_layouts=stereo`;
  const seq: string[] = [];
  for (let k = 0; k < n; k++) {
    parts.push(`${beep},apad=pad_dur=0.25[b${k}]`);
    seq.push(`[b${k}]`, `[j${k}]`);
  }
  parts.push(`${seq.join("")}concat=n=${2 * n}:v=0:a=1[out]`);
  must("ffmpeg", [...args, "-filter_complex", parts.join(";"), "-map", "[out]", "-c:a", "aac", "-b:a", "160k", out]);
}

/**
 * How much of a region is drawn on: the region is cut into rows x cols cells, and a cell counts when at least
 * `minShare` of its pixels differ from the stage. A sparse drawing (a title, a thin row of small icons) spread
 * over the box has a big bounding box but few cells. Pure, on an RGB buffer: tested.
 */
export function occupancyOf(buf: Uint8Array, w: number, h: number, bg: [number, number, number], rows = 6, cols = 4, minShare = 0.08):
  { share: number; bottomRow: boolean; cells: boolean[][] } {
  const hits = Array.from({ length: rows }, () => new Array(cols).fill(0));
  for (let y = 0; y < h; y++) {
    const r = Math.min(rows - 1, Math.floor((y * rows) / h));
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 3;
      if (Math.abs(buf[i] - bg[0]) + Math.abs(buf[i + 1] - bg[1]) + Math.abs(buf[i + 2] - bg[2]) > 48) hits[r][Math.min(cols - 1, Math.floor((x * cols) / w))]++;
    }
  }
  const cellPx = (w / cols) * (h / rows);
  const cells = hits.map((row) => row.map((n) => n >= cellPx * minShare));
  const on = cells.flat().filter(Boolean).length;
  return { share: on / (rows * cols), bottomRow: cells[rows - 1].some(Boolean), cells };
}

/**
 * The share of a region that is solid drawing: ink pixels whose whole (2r+1) square around them is ink too. Text,
 * labels, axes and thin lines erode away; bars, filled cells, icons and a big number keep a core. Pure: tested.
 */
export function solidShareOf(buf: Uint8Array, w: number, h: number, bg: [number, number, number], r: number): number {
  if (!w || !h) return 0;
  // summed-area table of the ink mask
  const S = new Int32Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 3;
      row += Math.abs(buf[i] - bg[0]) + Math.abs(buf[i + 1] - bg[1]) + Math.abs(buf[i + 2] - bg[2]) > 48 ? 1 : 0;
      S[(y + 1) * (w + 1) + x + 1] = S[y * (w + 1) + x + 1] + row;
    }
  }
  const side = (2 * r + 1) * (2 * r + 1);
  let solid = 0;
  for (let y = r; y < h - r; y++) {
    for (let x = r; x < w - r; x++) {
      const x0 = x - r, y0 = y - r, x1 = x + r + 1, y1 = y + r + 1;
      const n = S[y1 * (w + 1) + x1] - S[y0 * (w + 1) + x1] - S[y1 * (w + 1) + x0] + S[y0 * (w + 1) + x0];
      if (n === side) solid++;
    }
  }
  return solid / (w * h);
}

/** solidShareOf() on a region of a still; `rFull` is the radius in full-size pixels. */
export function solidShare(png: string, region: { x: number; y: number; w: number; h: number }, bg: [number, number, number], scale: number, rFull: number): number {
  const rx = Math.round(region.x * scale), ry = Math.round(region.y * scale);
  const rw = Math.round(region.w * scale), rh = Math.round(region.h * scale);
  const r = spawnSync("ffmpeg", ["-v", "error", "-i", png, "-vf", `crop=${rw}:${rh}:${rx}:${ry}`, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 1 << 28 });
  const buf = r.stdout as Buffer;
  if (!buf || buf.length < rw * rh * 3) return 0;
  return solidShareOf(buf, rw, rh, bg, Math.max(1, Math.round(rFull * scale)));
}

/** occupancyOf() on a region of a still. */
export function occupancy(png: string, region: { x: number; y: number; w: number; h: number }, bg: [number, number, number], scale = 1) {
  const rx = Math.round(region.x * scale), ry = Math.round(region.y * scale);
  const rw = Math.round(region.w * scale), rh = Math.round(region.h * scale);
  const r = spawnSync("ffmpeg", ["-v", "error", "-i", png, "-vf", `crop=${rw}:${rh}:${rx}:${ry}`, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 1 << 28 });
  const buf = r.stdout as Buffer;
  if (!buf || buf.length < rw * rh * 3) return { share: 0, bottomRow: false, cells: [] as boolean[][] };
  return occupancyOf(buf, rw, rh, bg);
}

/** Bounding box of pixels that differ from `bg` inside an RGB still, as fractions of the region. */
export function contentBox(png: string, region: { x: number; y: number; w: number; h: number }, bg: [number, number, number], scale = 1, threshold = 48):
  { area: number; bottom: number; top: number; left: number; right: number; empty: boolean } {
  const rx = Math.round(region.x * scale), ry = Math.round(region.y * scale);
  const rw = Math.round(region.w * scale), rh = Math.round(region.h * scale);
  const r = spawnSync("ffmpeg", ["-v", "error", "-i", png, "-vf", `crop=${rw}:${rh}:${rx}:${ry}`, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"],
    { maxBuffer: 1 << 28 });
  const buf = r.stdout as Buffer;
  if (!buf || buf.length < rw * rh * 3) return { area: 0, bottom: 0, top: 0, left: 0, right: 0, empty: true };
  const rowHits = new Array(rh).fill(0);
  const colHits = new Array(rw).fill(0);
  for (let y = 0; y < rh; y++) {
    for (let x = 0; x < rw; x++) {
      const i = (y * rw + x) * 3;
      const d = Math.abs(buf[i] - bg[0]) + Math.abs(buf[i + 1] - bg[1]) + Math.abs(buf[i + 2] - bg[2]);
      if (d > threshold) {
        rowHits[y]++;
        colHits[x]++;
      }
    }
  }
  const minRow = Math.max(2, rw * 0.01), minCol = Math.max(2, rh * 0.01);
  const ys = rowHits.map((v, i) => (v >= minRow ? i : -1)).filter((i) => i >= 0);
  const xs = colHits.map((v, i) => (v >= minCol ? i : -1)).filter((i) => i >= 0);
  if (!ys.length || !xs.length) return { area: 0, bottom: 0, top: 0, left: 0, right: 0, empty: true };
  const top = ys[0] / rh, bottom = (ys[ys.length - 1] + 1) / rh;
  const left = xs[0] / rw, right = (xs[xs.length - 1] + 1) / rw;
  return { area: (bottom - top) * (right - left), bottom, top, left, right, empty: false };
}

export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h.slice(0, 6);
  const n = parseInt(full, 16);
  return Number.isFinite(n) ? [(n >> 16) & 255, (n >> 8) & 255, n & 255] : [0, 0, 0];
}

/**
 * The sides of a region the drawing touches: ink in the outermost `band` columns or rows. A graphic box clips
 * its content, so ink on its edge means text or a shape ran past it and was cut off ("The side dishes" losing its
 * last letters). Pure, on an RGB buffer: tested.
 */
export function edgesTouchedOf(buf: Uint8Array, w: number, h: number, bg: [number, number, number], band = 1, minPx = 3): string[] {
  const ink = (x: number, y: number) => {
    const i = (y * w + x) * 3;
    return Math.abs(buf[i] - bg[0]) + Math.abs(buf[i + 1] - bg[1]) + Math.abs(buf[i + 2] - bg[2]) > 48;
  };
  const count = (xs: number[], ys: number[]) => {
    let n = 0;
    for (const y of ys) for (const x of xs) if (ink(x, y)) n++;
    return n;
  };
  const range = (a: number, b: number) => Array.from({ length: Math.max(0, b - a) }, (_, i) => a + i);
  const allX = range(0, w), allY = range(0, h);
  const out: string[] = [];
  if (count(range(0, band), allY) >= minPx) out.push("left");
  if (count(range(w - band, w), allY) >= minPx) out.push("right");
  if (count(allX, range(0, band)) >= minPx) out.push("top");
  if (count(allX, range(h - band, h)) >= minPx) out.push("bottom");
  return out;
}

/** edgesTouchedOf() on a region of a still. */
export function edgesTouched(png: string, region: { x: number; y: number; w: number; h: number }, bg: [number, number, number], scale = 1): string[] {
  const rx = Math.round(region.x * scale), ry = Math.round(region.y * scale);
  const rw = Math.round(region.w * scale), rh = Math.round(region.h * scale);
  const r = spawnSync("ffmpeg", ["-v", "error", "-i", png, "-vf", `crop=${rw}:${rh}:${rx}:${ry}`, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 1 << 28 });
  const buf = r.stdout as Buffer;
  if (!buf || buf.length < rw * rh * 3) return [];
  return edgesTouchedOf(buf, rw, rh, bg);
}

export type Blob = { left: number; top: number; w: number; h: number; fill: number };

/**
 * The connected shapes of strong ink in a region (4-connected pixels at least `threshold` from the stage colour),
 * each as its bounding box in shares of the region and `fill`, the share of that box that is inked. Shapes under
 * `minShare` of the region on both sides (letters, small icons) are left out. Pure, on an RGB buffer: tested.
 */
export function blobsOf(buf: Uint8Array, w: number, h: number, bg: [number, number, number], threshold = 100, minShare = 0.15): Blob[] {
  const ink = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    ink[i] = Math.abs(buf[3 * i] - bg[0]) + Math.abs(buf[3 * i + 1] - bg[1]) + Math.abs(buf[3 * i + 2] - bg[2]) > threshold ? 1 : 0;
  }
  const seen = new Uint8Array(w * h);
  const out: Blob[] = [];
  const stack: number[] = [];
  for (let s = 0; s < w * h; s++) {
    if (!ink[s] || seen[s]) continue;
    let x0 = w, x1 = 0, y0 = h, y1 = 0, px = 0;
    seen[s] = 1;
    stack.push(s);
    while (stack.length) {
      const p = stack.pop()!;
      const x = p % w, y = (p - x) / w;
      px++;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      const near = [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1];
      for (const q of near) if (q >= 0 && ink[q] && !seen[q]) { seen[q] = 1; stack.push(q); }
    }
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1;
    if (bw / w < minShare && bh / h < minShare) continue;
    out.push({ left: x0 / w, top: y0 / h, w: bw / w, h: bh / h, fill: px / (bw * bh) });
  }
  return out.sort((a, b) => b.w * b.h - a.w * a.h);
}

/** blobsOf() on a region of a still. */
export function blobs(png: string, region: { x: number; y: number; w: number; h: number }, bg: [number, number, number], scale: number, threshold = 100): Blob[] {
  const rx = Math.round(region.x * scale), ry = Math.round(region.y * scale);
  const rw = Math.round(region.w * scale), rh = Math.round(region.h * scale);
  const r = spawnSync("ffmpeg", ["-v", "error", "-i", png, "-vf", `crop=${rw}:${rh}:${rx}:${ry}`, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 1 << 28 });
  const buf = r.stdout as Buffer;
  if (!buf || buf.length < rw * rh * 3) return [];
  return blobsOf(buf, rw, rh, bg, threshold);
}

/**
 * Sound levels of `file` from `from` for `dur` seconds: the RMS level in dBFS of every `step` seconds (mono,
 * 16 kHz), or null when the file has no readable sound there.
 */
export function soundLevels(file: string, from: number, dur: number, step = 0.01, af = ""): number[] | null {
  const rate = 16000;
  const r = spawnSync("ffmpeg", ["-v", "error", "-ss", Math.max(0, from).toFixed(4), "-t", dur.toFixed(4), "-i", file, "-vn", ...(af ? ["-af", af] : []), "-ac", "1",
    "-ar", String(rate), "-f", "s16le", "-"], { maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0 || !r.stdout || !r.stdout.length) return null;
  const buf = r.stdout as Buffer;
  const n = Math.floor(buf.length / 2);
  const per = Math.max(1, Math.round(step * rate));
  const out: number[] = [];
  for (let a = 0; a + per <= n; a += per) {
    let sum = 0;
    for (let i = a; i < a + per; i++) {
      const v = buf.readInt16LE(i * 2) / 32768;
      sum += v * v;
    }
    out.push(10 * Math.log10(sum / per + 1e-12));
  }
  return out.length ? out : null;
}

/** RMS level in dBFS of the last `sec` seconds of a file's sound, and of the whole sound (for the ending check). */
export function endLevel(file: string, sec = 0.05): { end: number; body: number } | null {
  const d = probe(file).duration;
  if (!d) return null;
  const all = soundLevels(file, 0, d, 0.05);
  const tail = soundLevels(file, Math.max(0, d - 0.3), 0.3, 0.01);
  if (!all || !tail) return null;
  const pow = (xs: number[]) => 10 * Math.log10(xs.reduce((n, x) => n + Math.pow(10, x / 10), 0) / xs.length + 1e-12);
  return { end: pow(tail.slice(-Math.max(1, Math.round(sec / 0.01)))), body: pow(all) };
}

/** The mean luma (0 to 255) of every frame of a video, from a 16x9 grey thumbnail per frame. */
export function frameLumas(file: string): number[] {
  const r = spawnSync("ffmpeg", ["-v", "error", "-i", file, "-an", "-vf", "scale=16:9,format=gray", "-f", "rawvideo", "-"], { maxBuffer: 1 << 28 });
  if (r.status !== 0 || !r.stdout) return [];
  const buf = r.stdout as Buffer;
  const out: number[] = [];
  for (let i = 0; i + 144 <= buf.length; i += 144) {
    let s = 0;
    for (let j = 0; j < 144; j++) s += buf[i + j];
    out.push(s / 144);
  }
  return out;
}

/** Writes frame `n` (0-based) of a video as a high-quality JPEG. */
export function extractFrame(file: string, n: number, out: string): void {
  fs.mkdirSync(path.dirname(out), { recursive: true });
  must("ffmpeg", ["-y", "-v", "error", "-i", file, "-vf", `select=eq(n\\,${n})`, "-frames:v", "1", "-q:v", "2", out]);
}
