/**
 * The motion language's helpers, for graphics (re-exported by slot.ts). Calm easing (easeOut, calm, morph) for
 * things that carry over; the playful set (pop, rise, wordRise, typed, caret, sweep, pulse, stepBack, cascade) for
 * entrances that land on their words. Settled things rest: only `pulse` moves a settled item, and never text.
 * Pure module: the toolkit's tests hold it.
 */

const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

/** Calm ease out (cubic): fast start, soft landing, never past 1. */
export const easeOut = (t: number) => 1 - Math.pow(1 - clamp01(t), 3);

/** Calm ease in and out (cubic), never past 1: for things that move or change from one state to the next. */
export const calm = (t: number) => {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
};

/** A value carried from `a` to `b` as `p` goes 0 to 1 (calm ease): a bar's length, a shape's position, a size. */
export const morph = (a: number, b: number, p: number) => a + (b - a) * calm(p);

/** A box carried from one place to the next (calm ease): the same element moving into the next diagram. */
export function morphRect(a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }, p: number) {
  return { x: morph(a.x, b.x, p), y: morph(a.y, b.y, p), w: morph(a.w, b.w, p), h: morph(a.h, b.h, p) };
}

/** A number counting from `a` to `b` as `p` goes 0 to 1 (calm ease), as text with `decimals` places. */
export const countTo = (a: number, b: number, p: number, decimals = 0) => morph(a, b, p).toFixed(decimals);

/**
 * Playful motion (plan `motion: "playful"`): modern and minimal, never busy. A soft spring that settles with at
 * most `over` (4 % by default, never more than 6 %) past its target, then rests: soft scale and slide entrances.
 */
export function soft(t: number, over = 0.04): number {
  const x = clamp01(t);
  const o = Math.min(0.06, Math.max(0, over));
  if (o === 0) return easeOut(x);
  // an ease-out-back whose peak past 1 is exactly `o`: peak = 1 + 4 c^3 / (27 (c + 1)^2), solved for c
  let lo = 0, hi = 3;
  for (let k = 0; k < 40; k++) {
    const c = (lo + hi) / 2;
    if ((4 * c * c * c) / (27 * (c + 1) * (c + 1)) < o) lo = c; else hi = c;
  }
  const c1 = lo, c3 = c1 + 1, y = x - 1;
  return 1 + c3 * y * y * y + c1 * y * y;
}

/** Staggered reveal: item `i` of `n` starts a `gap` share later than the one before; 0 to 1 per item (calm ease out). */
export function stagger(p: number, i: number, n: number, gap = 0.12): number {
  const span = Math.max(0.05, 1 - gap * Math.max(0, n - 1));
  return easeOut((clamp01(p) - gap * i) / span);
}

/**
 * Small looping idle motion, so a held graphic never feels frozen: a slow sine of amplitude `amp` (px or a share)
 * with period `periodSec`. Keep it tiny (2 to 4 px, or 1 to 2 % scale) and on one element at a time.
 */
export const idle = (frame: number, fps: number, amp = 3, periodSec = 3.2, phase = 0) =>
  amp * Math.sin((2 * Math.PI * frame) / (fps * periodSec) + phase);

// ---------------------------------------------------------------- playful entrances (frames, landing on words)

/** Ease out with a back overshoot (`s` 1.7: about 10 % past 1, then back), for small objects popping in. */
export function backOut(t: number, s = 1.7): number {
  const x = clamp01(t) - 1;
  return 1 + (s + 1) * x * x * x + s * x * x;
}

/** 0 to 1 progress over `len` frames from `start - lead` (the entrance begins a little before its word). */
export const progress = (frame: number, start: number, len: number, lead = 0) => clamp01((frame - (start - lead)) / Math.max(1, len));

/**
 * Pop: an object (a tile, a chip, an icon, a bubble) scales from 0.4 to 1 with a back overshoot over 16 frames,
 * starting 3 frames before its word. Returns the scale and opacity to apply.
 */
export function pop(frame: number, start: number, len = 16, lead = 3): { scale: number; opacity: number } {
  const p = progress(frame, start, len, lead);
  return { scale: p <= 0 ? 0.4 : 0.4 + 0.6 * backOut(p), opacity: Math.min(1, p * 2.5) };
}

/** Rise: text or a larger card comes up 46 px with scale 0.94 to 1 over 14 frames (ease out), 3 frames before its word. */
export function rise(frame: number, start: number, len = 14, lead = 3, dist = 46): { y: number; scale: number; opacity: number } {
  const p = easeOut(progress(frame, start, len, lead));
  return { y: (1 - p) * dist, scale: 0.94 + 0.06 * p, opacity: p };
}

/** One word of kinetic text rising on its own spoken word: up 0.35 of the font size, blur 8 px to 0, over 9 frames. */
export function wordRise(frame: number, start: number, size: number, len = 9, lead = 2): { y: number; blur: number; opacity: number } {
  const p = easeOut(progress(frame, start, len, lead));
  return { y: (1 - p) * size * 0.35, blur: (1 - p) * 8, opacity: p };
}

/**
 * Frames for each of `count` words of a line: the spoken frames when there is one per word, else spread evenly
 * from the first to the last spoken frame (or `gap` frames apart from `start` when nothing is said).
 */
export function spreadFrames(count: number, spoken: number[], start = 0, gap = 5): number[] {
  if (spoken.length === count) return spoken;
  if (spoken.length >= 2) {
    const a = spoken[0], b = spoken[spoken.length - 1];
    return Array.from({ length: count }, (_, i) => Math.round(a + ((b - a) * i) / Math.max(1, count - 1)));
  }
  const a = spoken[0] ?? start;
  return Array.from({ length: count }, (_, i) => a + i * gap);
}

/** Cascade: item `i` of a group starts `gap` frames after the one before (3 by default), left to right. */
export const cascade = (start: number, i: number, gap = 3) => start + i * gap;

/** Typewriter: the visible part of `text` typed from `start` to `end` (frames; the spoken phrase), or at `cps` characters a second. */
export function typed(text: string, frame: number, start: number, end: number | null = null, fps = 30, cps = 28): string {
  const n = end !== null && end > start
    ? Math.round(((frame - start) / (end - start)) * text.length)
    : Math.floor(((frame - start) / fps) * cps);
  return text.slice(0, Math.max(0, Math.min(text.length, n)));
}

/** A typing caret: on for 15 frames, off for 15. */
export const caret = (frame: number, period = 30) => Math.floor(frame / (period / 2)) % 2 === 0;

/** A light sweep once across the payoff: the bar's left edge in % of the item (-15 to 115) over 18 frames, or null when not running. */
export function sweep(frame: number, start: number, len = 18): number | null {
  const p = calm(progress(frame, start, len));
  return p > 0 && p < 1 ? -15 + 130 * p : null;
}

/**
 * Pulse: a gentle scale (1 + 2.5 %) breathing on the active item once it has landed (from `start` + 14 frames,
 * ramping in over 15), about a 1.8 s period. One item at a time, never on text (settled text must not jitter).
 */
export function pulse(frame: number, start: number, fps = 30, amp = 0.025): number {
  const f = frame - start - 14;
  return f > 0 ? 1 + amp * Math.sin((f / fps) * Math.PI * 1.1) * Math.min(1, f / 15) : 1;
}

/**
 * Step back: an earlier item that stays on screen when the next idea lands blurs (6 px), shrinks a little and
 * fades to `to` (0.3) over 14 frames; with `leave` it goes: up 30 px, scale 0.94, out over 10 frames.
 */
export function stepBack(frame: number, start: number, leave = false, to = 0.3): { opacity: number; blur: number; scale: number; y: number } {
  if (leave) {
    const p = easeOut(progress(frame, start, 10, 2));
    return { opacity: 1 - p, blur: 0, scale: 1 - 0.06 * p, y: -30 * p };
  }
  const p = easeOut(progress(frame, start, 14, 2));
  return { opacity: 1 - p * (1 - to), blur: 6 * p, scale: 1 - 0.04 * p, y: 0 };
}
