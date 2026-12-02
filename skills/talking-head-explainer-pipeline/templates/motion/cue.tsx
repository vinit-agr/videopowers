// Word-timed motion kit (references/motion.md, section 3): every element lands on the word the speaker says for it.
// Copy into motion/src/lib/, call setWords() once with transcript/words.json ([{w, s, e}] in source-cut seconds),
// and set THEME to the look tokens of this video (fonts and colours from the style file).
// Inside the edit, a beat's BeatCtx gives its local frame and the source frame under its first frame (srcStart); a
// phrase is found in the transcript at or after that point. Outside the edit everything draws settled.
// A phrase that doesn't match throws (naming the phrase and the beat), so the builder fixes the phrase instead of
// guessing. Frames use the composition's own frame rate (useVideoConfig), never a fixed 30.
import React from "react";
import { Easing, interpolate, useVideoConfig } from "remotion";
import { useBeat, type Beat } from "./ctx";

export const THEME = { display: "sans-serif", body: "sans-serif", text: "white", accent: "currentColor", ink: "black" };
const cl = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
type Word = { w: string; s: number; e: number; n: string };
let WORDS: Word[] = [];
const norm = (s: string) => s.toLowerCase().replace(/[’']/g, "").replace(/[^a-z0-9$]+/g, "");
const toks = (p: string) => p.split(/\s+/).map(norm).filter(Boolean);
export const setWords = (ws: { w: string; s: number; e: number }[]) => { WORDS = ws.map(x => ({ ...x, n: norm(x.w) })); cache.clear(); };

/** First match of a phrase at or after `from` (seconds). Tolerant of transcript slips: 60 % of the words must match in
 *  order. Throws CUE MISSING when nothing matches within `span` seconds; `beat` names the beat in the message. */
const cache = new Map<string, number>();
export const findPhrase = (phrase: string, from: number, span = 45, beat?: Beat | null): number => {
  const key = `${phrase}@${from.toFixed(2)}`;
  if (cache.has(key)) return cache.get(key)!;
  const t = toks(phrase), need = Math.max(1, Math.ceil(t.length * 0.6));
  let best = -1, bestScore = 0;
  for (let i = 0; i < WORDS.length; i++) {
    if (WORDS[i].s < from - 1.2) continue;
    if (WORDS[i].s > from + span) break;
    let sc = 0;
    for (let j = 0; j < t.length && i + j < WORDS.length; j++) if (WORDS[i + j].n === t[j]) sc++;
    if (sc > bestScore && sc >= need) { best = i; bestScore = sc; if (sc === t.length) break; }
  }
  if (best < 0) {
    const where = beat ? `beat ${beat.id ?? `at source frame ${beat.srcStart}`}` : `the search from ${from.toFixed(2)}s`;
    throw new Error(`CUE MISSING: "${phrase}" is not in the transcript within ${span}s after ${from.toFixed(2)}s (${where}). `
      + "Fix the phrase to the words actually said.");
  }
  cache.set(key, best);
  return best;
};

/** Local frame where word k of the phrase starts (k = -1: its last word). A number = seconds after the beat start. */
export const useCueFrame = (at: string | number | undefined, k = 0): number | null => {
  const b = useBeat(), { fps } = useVideoConfig();
  if (!b || at === undefined) return null;
  if (typeof at === "number") return Math.round(at * fps);
  const t0 = b.srcStart / fps, i = findPhrase(at, t0, undefined, b);
  const w = WORDS[Math.min(WORDS.length - 1, i + (k === -1 ? toks(at).length - 1 : k))];
  return Math.round((w.s - t0) * fps);
};
/** 0..1 progress of something starting `lead` frames before its cue, over `len` frames. 1 when there is no beat. */
export const useCue = (at: string | number | undefined, o: { k?: number; lead?: number; len?: number; ease?: (x: number) => number } = {}) => {
  const b = useBeat(), cf = useCueFrame(at, o.k);
  if (!b || cf === null) return 1;
  const st = cf - (o.lead ?? 3);
  return interpolate(b.f, [st, st + (o.len ?? 14)], [0, 1], { ...cl, easing: o.ease ?? Easing.out(Easing.cubic) });
};
export const useBeatT = () => { const b = useBeat(), { fps } = useVideoConfig(); return b ? b.f / fps : 0; };

const backOut = Easing.out(Easing.back(1.7));
export type Fx = "rise" | "pop" | "drop" | "left" | "right" | "fade" | "wipe";
/** An element that lands on its word; `out` leaves on another phrase; `dim` steps back (fade and a little blur). */
export const Cue: React.FC<{ at?: string | number; k?: number; fx?: Fx; out?: string | number; dim?: string | number; lead?: number; block?: boolean; style?: React.CSSProperties; children: React.ReactNode }> =
  ({ at, k, fx = "rise", out, dim, lead, block, style, children }) => {
    const live = !!useBeat();
    const pop = fx === "pop" || fx === "drop";
    const p = useCue(at, { k, lead, len: pop ? 16 : 14, ease: pop ? backOut : undefined });
    const po = useCue(out, { lead: 2, len: 10, ease: Easing.in(Easing.cubic) });
    const pd = useCue(dim, { lead: 2, len: 14 });
    const gone = out === undefined ? 0 : live ? po : 1, d = dim === undefined ? 0 : pd, q = Math.min(1, p);
    let tf = "";
    if (fx === "rise") tf = `translateY(${(1 - p) * 46}px) scale(${0.94 + 0.06 * q})`;
    if (fx === "pop") tf = `scale(${0.4 + 0.6 * p})`;
    if (fx === "drop") tf = `translateY(${(1 - p) * -70}px)`;
    if (fx === "left") tf = `translateX(${(1 - p) * -90}px)`;
    if (fx === "right") tf = `translateX(${(1 - p) * 90}px)`;
    if (gone) tf += ` translateY(${-gone * 30}px) scale(${1 - gone * 0.06})`;
    const clip = fx === "wipe" ? `inset(-20% ${(1 - q) * 100}% -20% -5%)` : undefined;
    return <div style={{ display: block ? "block" : "inline-block", opacity: (fx === "wipe" ? Math.min(1, q * 3) : q) * (1 - gone) * (1 - d * 0.7),
      transform: tf || undefined, clipPath: clip, filter: d > 0.01 ? `blur(${d * 6}px)` : undefined, transformOrigin: "50% 60%", ...style }}>{children}</div>;
  };

/** Kinetic text: words appear as the speaker says the phrase (spoken timing when the word counts match). */
export const Say: React.FC<{ text: string; at?: string; size?: number; color?: string; hl?: string[]; hlColor?: string; width?: number; style?: React.CSSProperties }> =
  ({ text, at, size = 110, color = THEME.text, hl = [], hlColor = THEME.accent, width, style }) => {
    const b = useBeat(), { fps } = useVideoConfig(), parts = text.split(" ");
    let fr: number[] | null = null;
    if (b && at) {
      const t0 = b.srcStart / fps, i = findPhrase(at, t0, undefined, b), n = toks(at).length;
      const s = WORDS[i].s, e = WORDS[Math.min(WORDS.length - 1, i + n - 1)].e;
      fr = parts.length === n ? parts.map((_, j) => Math.round((WORDS[i + j].s - t0) * fps))
        : parts.map((_, j) => Math.round((s + ((e - s) * j) / parts.length - t0) * fps));
    }
    return <div style={{ fontFamily: THEME.display, fontWeight: 800, fontSize: size, color, lineHeight: 1.08, display: "flex", flexWrap: "wrap", columnGap: size * 0.26, width, ...style }}>
      {parts.map((w, i) => {
        const p = fr && b ? interpolate(b.f, [fr[i] - 2, fr[i] + 7], [0, 1], { ...cl, easing: Easing.out(Easing.cubic) }) : 1;
        return <span key={i} style={{ display: "inline-block", opacity: p, transform: `translateY(${(1 - p) * size * 0.35}px)`, filter: p < 1 ? `blur(${(1 - p) * 8}px)` : undefined,
          color: hl.includes(w.replace(/[^\w$%+]/g, "")) ? hlColor : undefined }}>{w}</span>;
      })}
    </div>;
  };

/** A number that counts up from its spoken word. plain: no thousands separators (years, IDs). */
export const Count: React.FC<{ to: number; from?: number; at?: string | number; dur?: number; prefix?: string; suffix?: string; plain?: boolean }> =
  ({ to, from = 0, at, dur = 0.9, prefix = "", suffix = "", plain }) => {
    const { fps } = useVideoConfig();
    const p = useCue(at, { lead: 2, len: Math.round(dur * fps) });
    return <span style={{ fontVariantNumeric: "tabular-nums" }}>{prefix}{Math.round(from + (to - from) * p).toLocaleString("en-US", { useGrouping: !plain })}{suffix}</span>;
  };

/** Typed text across the spoken phrase (spoken: true) or at `cps` characters per second from the cue. */
export const useTyped = (text: string, at: string | number | undefined, o: { cps?: number; spoken?: boolean } = {}) => {
  const b = useBeat(), { fps } = useVideoConfig(), cf = useCueFrame(at);
  if (!b || cf === null) return text;
  if (o.spoken && typeof at === "string") {
    const t0 = b.srcStart / fps, i = findPhrase(at, t0, undefined, b);
    const e = Math.round((WORDS[Math.min(WORDS.length - 1, i + toks(at).length - 1)].e - t0) * fps);
    return text.slice(0, Math.round(interpolate(b.f, [cf - 2, e], [0, text.length], cl)));
  }
  return text.slice(0, Math.max(0, Math.round(((b.f - cf + 2) / fps) * (o.cps ?? 28))));
};

/** The active item breathes after it lands (a small scale pulse on one item, never on a whole graphic). */
export const Pulse: React.FC<{ at?: string | number; amp?: number; children: React.ReactNode }> = ({ at, amp = 0.025, children }) => {
  const b = useBeat(), { fps } = useVideoConfig(), cf = useCueFrame(at) ?? 0, f = b ? b.f - cf - 14 : 0;
  const s = b && f > 0 ? 1 + amp * Math.sin((f / fps) * Math.PI * 1.1) * Math.min(1, f / 15) : 1;
  return <div style={{ display: "inline-block", transform: `scale(${s})` }}>{children}</div>;
};

/** Children enter one after another from the cue (cascade), `gap` frames apart. */
export const Stagger: React.FC<{ at?: string | number; gap?: number; fx?: Fx; style?: React.CSSProperties; children: React.ReactNode[] }> =
  ({ at, gap = 3, fx = "pop", style, children }) => (
    <div style={{ display: "flex", ...style }}>{children.map((c, i) => <Cue key={i} at={at} lead={3 - i * gap} fx={fx}>{c}</Cue>)}</div>
  );

/** One soft light bar passing once across the content on its cue (the key reveal). */
export const Sweep: React.FC<{ at?: string | number; children: React.ReactNode }> = ({ at, children }) => {
  const p = useCue(at, { lead: 0, len: 18, ease: Easing.inOut(Easing.cubic) });
  return <div style={{ position: "relative" }}>{children}
    {p > 0 && p < 1 && <div style={{ position: "absolute", top: "-6%", bottom: "-6%", left: `${-15 + 130 * p}%`, width: "12%", pointerEvents: "none",
      background: "linear-gradient(90deg, rgba(255,255,255,0), rgba(255,255,255,0.35), rgba(255,255,255,0))", filter: "blur(6px)", mixBlendMode: "screen" }} />}
  </div>;
};

/** A few pixels of bob on an object (never a text block), GPU-composited so it moves smoothly. */
export const Float: React.FC<{ amp?: number; speed?: number; phase?: number; children: React.ReactNode }> = ({ amp = 4, speed = 0.5, phase = 0, children }) => {
  const t = useBeatT();
  return <div style={{ transform: `translate3d(0, ${Math.sin(t * speed * Math.PI + phase) * Math.min(amp, 4)}px, 0)`, willChange: "transform" }}>{children}</div>;
};
