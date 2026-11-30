/**
 * The motion language's helpers, for graphics (re-exported by slot.ts). Calm easing only: nothing overshoots,
 * bounces or springs. Pure module: the toolkit's tests hold it.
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
