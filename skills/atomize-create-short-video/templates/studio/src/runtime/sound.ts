/**
 * The music's mix, frame by frame: where the speech is, the duck under it and the lift in pauses, the fade in and
 * out, and the loop segments with their crossfades. Pure module (no React, no Remotion): the render (parts.tsx),
 * the kit's lint and the "speech on top" check all use it, so what is measured is what plays.
 */
import type { Music, ShortData } from "./types";

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const db = (g: number) => 20 * Math.log10(Math.max(g, 1e-9));
const lin = (d: number) => Math.pow(10, d / 20);

/**
 * The stretches where the speech is (frames), from the words: words closer than `gapFrames` join one stretch (a
 * short gap between words never lifts the music, so it does not pump); each stretch runs `pad` frames past its
 * last word (word end times are often early). Pure: tested.
 */
export function speechRegions(words: { from: number; to: number }[], gapFrames: number, pad = 3): [number, number][] {
  const out: [number, number][] = [];
  for (const w of [...words].sort((a, b) => a.from - b.from)) {
    const last = out[out.length - 1];
    if (last && w.from - last[1] < gapFrames) last[1] = Math.max(last[1], w.to + pad);
    else out.push([w.from, w.to + pad]);
  }
  return out;
}

/**
 * The duck: the music's gain (linear) on frame f from the speech stretches alone: `bed` inside a stretch, `lift`
 * at least `ramp` frames away from one, and a ramp in dB between (down before a word starts, up after it ends).
 */
export function duckAt(m: Pick<Music, "bed" | "lift" | "ramp" | "speech">, f: number): number {
  if (!m.speech.length) return m.lift;
  let d = Infinity;
  for (const [a, b] of m.speech) {
    if (f >= a && f < b) return m.bed;
    d = Math.min(d, f < a ? a - f : f - b + 1);
  }
  const t = m.ramp > 0 ? clamp(d / m.ramp, 0, 1) : 1;
  return lin(db(m.bed) + (db(m.lift) - db(m.bed)) * t);
}

/** The music's whole envelope on frame f (linear): the duck, the fade in at the start and the fade out to silence on the last frame. */
export function musicGainAt(d: Pick<ShortData, "durationInFrames"> & { music?: Music | null }, f: number): number {
  const m = d.music;
  if (!m) return 0;
  let g = duckAt(m, f);
  if (m.fadeIn > 0 && f < m.fadeIn) g *= clamp((f + 1) / m.fadeIn, 0, 1);
  if (m.fadeOut > 0) g *= clamp((d.durationInFrames - 1 - f) / m.fadeOut, 0, 1);
  return g;
}

/** One play of the file: from frame `from` of the short, `frames` long, starting `trim` frames into the file, with crossfades in and out. */
export type MusicSegment = { from: number; frames: number; trim: number; xin: number; xout: number };

/**
 * The plays of the music file that cover the short: one from `trim` when the file is long enough (or of unknown
 * length), else the file to its end and then again from its start, each overlapping the one before by the
 * crossfade. Pure: tested.
 */
export function musicSegments(m: Pick<Music, "trim" | "fileFrames" | "xfade">, duration: number): MusicSegment[] {
  if (!m.fileFrames || m.fileFrames - m.trim >= duration) return [{ from: 0, frames: duration, trim: m.trim, xin: 0, xout: 0 }];
  const xf = Math.max(0, Math.min(m.xfade, Math.floor(m.fileFrames / 3)));
  const out: MusicSegment[] = [];
  let from = 0;
  let trim = clamp(m.trim, 0, Math.max(0, m.fileFrames - 1));
  for (let guard = 0; guard < 200 && from < duration; guard++) {
    const frames = Math.min(m.fileFrames - trim, duration - from);
    const last = from + frames >= duration;
    out.push({ from, frames, trim, xin: out.length ? xf : 0, xout: last ? 0 : xf });
    if (last) break;
    from = from + frames - xf;
    trim = 0;
  }
  return out;
}

/** A segment's crossfade weight on its local frame k (equal power: the sum of the two plays' energy stays even). */
export function segmentWeight(s: MusicSegment, k: number): number {
  let w = 1;
  if (s.xin > 0 && k < s.xin) w *= Math.sin((Math.PI / 2) * clamp((k + 0.5) / s.xin, 0, 1));
  if (s.xout > 0 && k >= s.frames - s.xout) w *= Math.cos((Math.PI / 2) * clamp((k - (s.frames - s.xout) + 0.5) / s.xout, 0, 1));
  return w;
}
