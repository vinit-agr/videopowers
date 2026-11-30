/**
 * The cut: a clip's pieces taken frame-exact from the clean footage (or the long video), pauses over
 * max_pause_s tightened, the lip-sync shifts applied to the picture, short audio fades at every join, and the
 * speech normalised to the loudness target.
 *
 * buildCutList() is pure (tested); cutClip() runs ffmpeg.
 */
import fs from "node:fs";
import path from "node:path";
import type { Clip, SyncShift } from "./finder";
import { encoderName, h264, normalizeLoudness, probe } from "./media";
import { END } from "../templates/studio/src/runtime/defaults";
import { must, round } from "./util";

export type CutSpan = {
  /** Timeline frames [a, b) on the long video's timeline (the words' clock). */
  a: number;
  b: number;
  /** Picture shift in frames: show footage frame a + shift at timeline frame a. */
  shift: number;
  /** First frame of this span in the short. */
  out: number;
  /** What sits before this span: a join between pieces, a tightened pause, a lip-sync boundary, or nothing. */
  before: "start" | "piece" | "pause" | "sync";
  piece: number;
};

/**
 * The close after the last word (endTail): `word` is the frame the last word ends on in the short, `frames` the
 * tail after it (the short ends at word + frames), `wanted` the tail the settings asked for (frames), `by` what
 * limited it, and `next` where the next word or sound starts in the source (timeline seconds, null when unknown).
 */
export type CutEnd = { word: number; frames: number; wanted: number; by: TailLimit; next: number | null };

export type CutList = { fps: number; spans: CutSpan[]; frames: number; joins: number[]; syncApplied: SyncShift[]; end?: CutEnd };

/** `tail`: the timeline time (seconds) the last piece runs to (endTail), when it is past the piece's own cut-out. */
export type CutOptions = { maxPause: number; keepPause: number; applySync: boolean; tail?: Tail | null };

/** The spans of a clip, in frames, ready to cut. */
export function buildCutList(clip: Clip, fps: number, opt: CutOptions): CutList {
  const F = (t: number) => Math.round(t * fps);
  const raw: { a: number; b: number; before: CutSpan["before"]; piece: number }[] = [];
  clip.pieces.forEach((p, k) => {
    const inPiece = clip.words.filter((w) => w.s >= p.start - 1e-3 && w.e <= p.end + 1e-3);
    let a = Number.isFinite(p.start_frame) && fps === clip.fps ? p.start_frame : F(p.cut_in);
    let before: CutSpan["before"] = k === 0 ? "start" : "piece";
    for (let i = 0; i + 1 < inPiece.length; i++) {
      const gap = inPiece[i + 1].s - inPiece[i].e;
      if (gap > opt.maxPause) {
        const b = F(inPiece[i].e + opt.keepPause / 2);
        raw.push({ a, b, before, piece: p.n });
        a = F(inPiece[i + 1].s - opt.keepPause / 2);
        before = "pause";
      }
    }
    const end = Number.isFinite(p.end_frame) && fps === clip.fps ? p.end_frame : F(p.cut_out);
    raw.push({ a, b: end, before, piece: p.n });
  });

  const sync = opt.applySync ? clip.sync || [] : [];
  const spans: CutSpan[] = [];
  let out = 0;
  for (const r of raw) {
    if (r.b <= r.a) continue;
    const cuts = new Set([r.a, r.b]);
    for (const s of sync) for (const t of [F(s.from), F(s.to)]) if (t > r.a && t < r.b) cuts.add(t);
    const pts = [...cuts].sort((x, y) => x - y);
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i], b = pts[i + 1];
      const mid = (a + b) / 2 / fps;
      const st = sync.find((s) => s.from <= mid && mid < s.to);
      const shift = st ? Math.round(st.shift_frames ?? st.shift_s * fps) : 0;
      spans.push({ a, b, shift, out, before: i === 0 ? r.before : "sync", piece: r.piece });
      out += b - a;
    }
  }
  // the tail: the last span runs on past its last word with its own lip-sync shift (no new sync cut inside the tail)
  const last = spans[spans.length - 1];
  let end: CutEnd | undefined;
  if (last) {
    const lastWord = clip.words.filter((w) => w.e <= (clip.pieces[clip.pieces.length - 1]?.end ?? Infinity) + 1e-3).pop();
    const endFrame = opt.tail ? F(opt.tail.endAt) : last.b;
    if (endFrame > last.b) {
      out += endFrame - last.b;
      last.b = endFrame;
    }
    const wordAt = lastWord ? Math.min(out, Math.round(toOut({ fps, spans, frames: out, joins: [], syncApplied: [] }, lastWord.e))) : out;
    end = { word: wordAt, frames: out - wordAt, wanted: Math.round((opt.tail?.wanted ?? 0) * fps), by: opt.tail?.by ?? "finder", next: opt.tail?.next ?? null };
  }
  const joins = spans.filter((s) => s.before === "piece" || s.before === "pause").map((s) => s.out);
  const syncApplied = sync.filter((s) => clip.pieces.some((p) => s.from < p.cut_out && s.to > p.cut_in));
  return { fps, spans, frames: out, joins, syncApplied, ...(end ? { end } : {}) };
}

/** What limited the tail: the setting, the next word in the long video's words file, the next sound, the end of the source, or (no words file and no readable sound) the finder's own cut-out. */
export type TailLimit = "setting" | "next word" | "next sound" | "source end" | "finder";

export type Tail = { endAt: number; tail: number; wanted: number; by: TailLimit; next: number | null };

/** Sound levels in dBFS, one per `step` seconds, starting at `t0` (timeline seconds). */
export type Levels = { t0: number; step: number; db: number[] };

/**
 * Where the next sound starts after the last word, from the levels (timeline seconds), Infinity when the window
 * stays quiet, or null when the sound never settles after the word (music, a noisy room: the sound cannot tell).
 * Quiet is 50 ms below max(the last word's loudest level - 30 dB, the window's floor + 10 dB); a new sound is 30 ms
 * at least 6 dB above that (so the word's own ragged decay is not taken for a new sound). A window whose quietest
 * level is within 20 dB of the word's loudest never settles. Pure: tested.
 */
export function nextSound(lv: Levels, wordStart: number, wordEnd: number): number | null {
  const at = (i: number) => lv.t0 + i * lv.step;
  const inWord = lv.db.filter((_, i) => at(i) >= wordStart - 1e-6 && at(i) < wordEnd);
  const after = lv.db.map((d, i) => ({ d, t: at(i) })).filter((x) => x.t >= wordEnd - 1e-6);
  if (!inWord.length || !after.length) return null;
  const peak = Math.max(...inWord);
  const floor = Math.min(...after.map((x) => x.d));
  // a room as loud as the word (music, noise): the sound cannot tell where the next word starts
  if (peak - floor < 20) return null;
  const thr = Math.max(peak - 30, floor + 10);
  const run = (i: number, n: number, ok: (d: number) => boolean) => i + n <= after.length && after.slice(i, i + n).every((x) => ok(x.d));
  const still = Math.max(1, Math.round(0.05 / lv.step));
  const hold = Math.max(1, Math.round(0.03 / lv.step));
  let quiet = -1;
  for (let i = 0; i < after.length && quiet < 0; i++) if (run(i, still, (d) => d < thr)) quiet = i;
  if (quiet < 0) return null;
  for (let i = quiet + still; i < after.length; i++) if (run(i, hold, (d) => d >= thr + 6)) return after[i].t;
  return Infinity;
}

/**
 * The real tail after a clip's last word. It runs `want` seconds (at most END.tailMaxSec) past the last word, but
 * stops `guard` before the next word starts in the source. The next word comes from the long video's words file
 * (`nextWord`: its start, Infinity when the clip ends the video, null without a words file), checked against the
 * sound (`sound`: where the next sound starts, see nextSound): aligners often stretch the next word's start back
 * over the pause before it, so when the sound shows quiet there, the next sound counts; a sound before the next
 * word (a breath, a word the file missed) counts too. With neither, the finder's cut-out stands (it holds at most
 * half the gap to the next word, so it is always clear of it). Never shorter than the finder's cut-out, and never
 * past the end of the source. Pure: tested.
 */
export function endTail(o: {
  lastEnd: number; cutOut: number; want: number; guard: number; nextWord: number | null; sound: number | null; sourceEnd?: number;
}): Tail {
  const want = Math.max(0, Math.min(o.want, END.tailMaxSec));
  let next: number | null = null;
  let by: TailLimit = "setting";
  if (o.sound !== null) {
    next = o.sound;
    by = "next sound";
  } else if (o.nextWord !== null) {
    next = o.nextWord;
    by = "next word";
  }
  let endAt = o.lastEnd + want;
  if (next === null) {
    endAt = o.cutOut;
    by = "finder";
  } else if (Number.isFinite(next) && next - o.guard < endAt) endAt = next - o.guard;
  else by = "setting";
  if (o.sourceEnd !== undefined && o.sourceEnd - 0.05 < endAt) {
    endAt = o.sourceEnd - 0.05;
    by = "source end";
  }
  if (endAt < o.cutOut) endAt = o.cutOut;
  return { endAt: round(endAt), tail: round(endAt - o.lastEnd), wanted: want, by, next: next !== null && Number.isFinite(next) ? round(next) : null };
}

/**
 * Tallest picture the cut keeps, px. The full-screen layout covers 1920 px of height and zooms up to 1.4x for
 * framing, so 2160 (a 4K frame's height) is kept as it is; anything taller is scaled down.
 */
export const MAX_PICTURE_H = 2160;

/** Frame height the full-screen layout covers: a picture shorter than this is upscaled in the render. */
export const COVER_H = 1920;

/**
 * The picture filter of the cut: at most MAX_PICTURE_H tall with a proper (lanczos) scaler, and a light sharpen
 * only when the picture is shorter than the frame it covers (it will be upscaled). Pure: tested.
 */
export function pictureFilter(height: number): string {
  const scale = `scale=-2:'min(ih,${MAX_PICTURE_H})':flags=lanczos`;
  return height > 0 && height < COVER_H ? `${scale},unsharp=5:5:0.35:5:5:0` : scale;
}

/** Timeline seconds to the short's frame. A time inside a removed stretch maps to the next kept frame. */
export function toOut(list: CutList, t: number): number {
  const f = t * list.fps;
  for (const s of list.spans) {
    if (f < s.a) return s.out;
    if (f < s.b) return s.out + (f - s.a);
  }
  return list.frames;
}

export type OutWord = { w: string; s: number; e: number; from: number; to: number };

/** The clip's words on the short's timeline, in frames (from, to) and seconds (s, e). */
export function outWords(clip: Clip, list: CutList): OutWord[] {
  return clip.words.map((w) => {
    const from = Math.round(toOut(list, w.s));
    const to = Math.max(from + 1, Math.round(toOut(list, w.e)));
    return { w: w.w, s: round(from / list.fps), e: round(to / list.fps), from, to };
  });
}

/** Audio stretches: spans joined where only the lip-sync shift changes (the sound runs on there). */
export function audioRuns(list: CutList): { a: number; b: number; out: number; join: boolean }[] {
  const runs: { a: number; b: number; out: number; join: boolean }[] = [];
  for (const s of list.spans) {
    const last = runs[runs.length - 1];
    if (last && s.before === "sync" && last.b === s.a) last.b = s.b;
    else runs.push({ a: s.a, b: s.b, out: s.out, join: s.before === "piece" || s.before === "pause" });
  }
  return runs;
}

/**
 * Cut one clip: the picture from `picture` (with the shifts), the sound from `audio` (no shift), into `out`
 * at 30 fps with a keyframe every second, then the speech normalised to the loudness target. `endFade` (seconds):
 * the sound fades out over the end of the short, never earlier than the last word's end (the tail).
 */
export function cutClip(list: CutList, picture: string, audio: string, out: string, loud: { lufs: number; tp: number }, fade = 0.02, endFade = 0): void {
  const fps = list.fps;
  const filter = pictureFilter(probe(picture).height);
  const args = ["-y", "-v", "error"];
  const fl: string[] = [];
  let n = 0;
  list.spans.forEach((s, k) => {
    const start = Math.max(0, (s.a + s.shift) / fps);
    const frames = s.b - s.a;
    args.push("-ss", start.toFixed(4), "-t", (frames / fps + 0.25).toFixed(4), "-i", picture);
    // at most MAX_PICTURE_H tall: the portrait frame never needs more, and smaller files render faster
    fl.push(`[${n}:v]fps=${fps},trim=end_frame=${frames},setpts=PTS-STARTPTS,${filter},setsar=1,format=yuv420p[v${k}]`);
    n++;
  });
  const runs = audioRuns(list);
  runs.forEach((r, k) => {
    const d = (r.b - r.a) / fps;
    args.push("-ss", (r.a / fps).toFixed(4), "-t", (d + 0.1).toFixed(4), "-i", audio);
    fl.push(`[${n}:a]aresample=48000,aformat=channel_layouts=stereo,atrim=duration=${d.toFixed(4)},asetpts=PTS-STARTPTS,` +
      `afade=t=in:d=${fade},afade=t=out:st=${Math.max(0, d - fade).toFixed(4)}:d=${fade}[a${k}]`);
    n++;
  });
  fl.push(list.spans.map((_, k) => `[v${k}]`).join("") + `concat=n=${list.spans.length}:v=1:a=0[vo]`);
  const close = soundClose(list, endFade);
  fl.push(runs.map((_, k) => `[a${k}]`).join("") + `concat=n=${runs.length}:v=0:a=1` +
    (close ? `,afade=t=out:st=${close.start.toFixed(4)}:d=${close.dur.toFixed(4)}` : "") + `[ao]`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const raw = `${out}.raw.mp4`;
  must("ffmpeg", [...args, "-filter_complex", fl.join(";"), "-map", "[vo]", "-map", "[ao]", ...h264("master"),
    "-g", String(Math.round(fps)), "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", raw]);
  normalizeLoudness(raw, out, loud.lufs, loud.tp);
  fs.rmSync(raw, { force: true });
  const got = probe(out);
  if (Math.abs(got.duration - list.frames / fps) > 2 / fps + 0.05) {
    throw new Error(`cut length ${got.duration.toFixed(3)} s, expected ${(list.frames / fps).toFixed(3)} s`);
  }
}

/**
 * The sound's fade-out at the end (seconds on the short's timeline): `want` long, over the tail only (it starts no
 * earlier than the last word's end), or null for none. The loudness normalisation is a linear gain on the whole
 * cut, so the body is unchanged. Pure: tested.
 */
export function soundClose(list: CutList, want: number): { start: number; dur: number } | null {
  const total = list.frames / list.fps;
  const word = (list.end?.word ?? list.frames) / list.fps;
  const dur = Math.min(want, total - word);
  return want > 0 && dur >= 2 / list.fps ? { start: total - dur, dur } : null;
}

/** The last keyframe time at or before `t` (seconds), or 0. Pure: tested. */
export function keyBefore(keys: number[], t: number): number {
  let k = 0;
  for (const x of keys) if (x <= t + 1e-6 && x > k) k = x;
  return k;
}

/**
 * The source picture the final reads: the stretch of the source footage this clip uses, stream-copied (no
 * re-encode, so the final is one encode from source) from the keyframe before it. Returns the file and the
 * source time its first frame has; the final's spans are placed relative to that.
 */
export function sourceExcerpt(list: CutList, picture: string, out: string): { file: string; start: number; w: number; h: number } {
  const fps = list.fps;
  const from = Math.max(0, Math.min(...list.spans.map((s) => (s.a + s.shift) / fps)) - 0.5);
  const to = Math.max(...list.spans.map((s) => (s.b + s.shift) / fps)) + 0.5;
  const r = must("ffprobe", ["-v", "error", "-select_streams", "v:0", "-skip_frame", "nokey", "-read_intervals", `${Math.max(0, from - 12).toFixed(3)}%${(from + 0.1).toFixed(3)}`,
    "-show_entries", "frame=pts_time,best_effort_timestamp_time", "-of", "csv=p=0", picture]);
  const keys = r.stdout.split("\n").map((l) => Number(l.split(",").find((x) => x && x !== "N/A"))).filter((x) => Number.isFinite(x));
  const start = keyBefore(keys, from);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  // HEVC (often 10-bit, with open GOPs) stream-copied from a cut point can leave its first frames undecodable for
  // the renderer (the final then opens on black): for such a source, take the stretch as one near-lossless H.264
  // intermediate instead, at a very high bitrate, starting exactly at the keyframe time.
  const codec = probe(picture).codec ?? "";
  if (/hevc|h265/i.test(codec)) {
    const enc = encoderName();
    const q = enc === "libx264" ? ["-crf", "10", "-preset", "slow"] : ["-b:v", "120M", "-maxrate", "160M", "-bufsize", "240M"];
    must("ffmpeg", ["-y", "-v", "error", "-ss", start.toFixed(4), "-i", picture, "-t", (to - start).toFixed(4), "-map", "0:v:0",
      "-c:v", enc, ...q, "-pix_fmt", "yuv420p", "-g", "15", "-an", out]);
  } else {
    must("ffmpeg", ["-y", "-v", "error", "-ss", start.toFixed(4), "-i", picture, "-t", (to - start).toFixed(4), "-map", "0:v:0", "-c", "copy",
      "-avoid_negative_ts", "make_zero", out]);
  }
  const p = probe(out);
  return { file: out, start, w: p.width, h: p.height };
}
