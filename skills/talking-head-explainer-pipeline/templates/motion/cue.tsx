// Word-timed motion kit (references/motion.md, section 3): every element lands on the word the speaker says for it.
// Copy into motion/src/lib/, call setWords() once with transcript/words.json ([{w, s, e}] in source-cut seconds),
// and set THEME to the look tokens of this video (fonts and colours from the style file).
// Inside the edit, a beat's BeatCtx gives its local frame and the source frame under its first frame (srcStart); a
// phrase is found in the transcript at or after that point. Outside the edit (no beat: a graphic rendered on its own)
// everything draws settled and fully in, including elements that later leave (`out`) or step back (`dim`).
// Phrase matching is the same rule as scripts/word_times.py: exact match of normalised words (lowercase, punctuation
// stripped, digits and words as written), searching at or after the given time with a fixed 0.3 s look-back, no fuzzy
// fallback. A phrase that doesn't match throws (naming the phrase, the beat and the nearest candidate), so the builder
// fixes the phrase instead of guessing. Frames use the composition's own frame rate (useVideoConfig), never a fixed one;
// `lead`, `len` and `gap` props are frames at that rate, and their defaults are set in seconds.
import React from "react";
import { Easing, interpolate, useVideoConfig } from "remotion";
import { useBeat, type Beat } from "./ctx";

export const THEME = { display: "sans-serif", body: "sans-serif", text: "white", accent: "currentColor", ink: "black" };
const cl = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
export type Word = { w: string; s: number; e: number; n: string };
let WORDS: Word[] = [];
/** Seconds the search may start before the given time (a cue word said a moment before the beat's first frame). */
export const LOOK_BACK = 0.3;
/** Normalised word: lowercase, apostrophes dropped, everything but letters, digits, marks and $ stripped. */
export const norm = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[’']/g, "").replace(/[^\p{L}\p{M}\p{N}$]+/gu, "");
export const toks = (p: string) => p.split(/\s+/).map(norm).filter(Boolean);
export const setWords = (ws: { w: string; s: number; e: number }[]) => { WORDS = ws.map(x => ({ ...x, n: norm(x.w) })); cache.clear(); };
/** Frames for a duration in seconds at the composition's rate (at least `min`). */
export const sec = (s: number, fps: number, min = 0) => Math.max(min, Math.round(s * fps));
/** 0..1 from frame a to frame b; a zero or negative length is an instant step at b (a hard cut), never a throw. */
export const ramp = (f: number, a: number, b: number, easing?: (x: number) => number) =>
  b > a ? interpolate(f, [a, b], [0, 1], { ...cl, easing }) : f >= b ? 1 : 0;

/** Index of the first exact match of the phrase's words starting at or after `from - LOOK_BACK` seconds. Pure: works on
 *  any normalised word list. Throws CUE MISSING (with the nearest candidate) when there is none; `where` names the beat. */
export const matchPhrase = (words: Word[], phrase: string, from: number, where = `the search from ${from.toFixed(2)}s`): number => {
  const t = toks(phrase), n = t.length;
  if (!n) throw new Error(`CUE EMPTY: "${phrase}" has no words after normalising (${where}). Cue a spoken word.`);
  for (let i = 0; i + n <= words.length; i++) {
    if (words[i].s < from - LOOK_BACK) continue;
    let j = 0;
    while (j < n && words[i + j].n === t[j]) j++;
    if (j === n) return i;
  }
  // nearest candidate: the window with the most words in place, anywhere; ties go to the one closest to `from`
  let best = -1, bestScore = 0, bestDist = Infinity;
  for (let i = 0; i < words.length; i++) {
    let sc = 0;
    for (let j = 0; j < n && i + j < words.length; j++) if (words[i + j].n === t[j]) sc++;
    const d = Math.abs(words[i].s - from);
    if (sc > bestScore || (sc === bestScore && sc > 0 && d < bestDist)) { best = i; bestScore = sc; bestDist = d; }
  }
  const near = best < 0 ? "no candidate" : `nearest: "${words.slice(best, best + n).map(x => x.w).join(" ")}" at ${words[best].s.toFixed(2)}s`;
  throw new Error(`CUE MISSING: "${phrase}" is not in the transcript at or after ${from.toFixed(2)}s (${where}); ${near}. `
    + "Fix the phrase to the words actually said.");
};
/** Index of word k of a matched phrase (k = -1: its last word; negative counts from the end). Throws past the phrase. */
export const phraseWord = (i: number, phrase: string, k = 0): number => {
  const n = toks(phrase).length;
  if (!Number.isInteger(k) || k >= n || k < -n) throw new Error(`CUE WORD: k=${k} is outside "${phrase}" (${n} words; use 0..${n - 1} or -1 for the last).`);
  return i + (k < 0 ? n + k : k);
};

const cache = new Map<string, number>();
const whereOf = (from: number, beat?: Beat | null) => beat ? `beat ${beat.id ?? `at source frame ${beat.srcStart}`}` : `the search from ${from.toFixed(2)}s`;
/** First match of a phrase at or after `from` (seconds) in the words set with setWords(); `beat` names the beat in errors. */
export const findPhrase = (phrase: string, from: number, beat?: Beat | null): number => {
  const key = `${phrase}\u0000${from}`;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  const i = matchPhrase(WORDS, phrase, from, whereOf(from, beat));
  cache.set(key, i);
  return i;
};
/** The words of a matched phrase (always inside the transcript). */
const spoken = (phrase: string, from: number, beat?: Beat | null) => {
  const i = findPhrase(phrase, from, beat);
  return WORDS.slice(i, i + toks(phrase).length);
};

/** Pure form of useCueFrame: the local frame where word k of the phrase starts, for a beat at a frame rate. */
export const cueFrame = (at: string | number | undefined, k: number, b: Beat | null, fps: number): number | null => {
  if (!b || at === undefined) return null;
  if (typeof at === "number") return Math.round(at * fps);
  const t0 = b.srcStart / fps, w = WORDS[phraseWord(findPhrase(at, t0, b), at, k)];
  return Math.round((w.s - t0) * fps);
};
/** Local frame where word k of the phrase starts (k = -1: its last word). A number = seconds after the beat start. */
export const useCueFrame = (at: string | number | undefined, k = 0): number | null => {
  const b = useBeat(), { fps } = useVideoConfig();
  return cueFrame(at, k, b, fps);
};
/** 0..1 progress of something starting `lead` frames before its cue, over `len` frames. 1 when there is no beat. */
export const useCue = (at: string | number | undefined, o: { k?: number; lead?: number; len?: number; ease?: (x: number) => number } = {}) => {
  const b = useBeat(), { fps } = useVideoConfig(), cf = cueFrame(at, o.k ?? 0, b, fps);
  if (!b || cf === null) return 1;
  const st = cf - (o.lead ?? sec(0.1, fps));
  return ramp(b.f, st, st + (o.len ?? sec(0.47, fps)), o.ease ?? Easing.out(Easing.cubic));
};
export const useBeatT = () => { const b = useBeat(), { fps } = useVideoConfig(); return b ? b.f / fps : 0; };

const backOut = Easing.out(Easing.back(1.7));
export type Fx = "rise" | "pop" | "drop" | "left" | "right" | "fade" | "wipe";
/** An element that lands on its word; `out` leaves on another phrase; `dim` steps back (fade and a little blur).
 *  With no beat (a graphic drawn on its own) it draws settled: fully in, not gone, not dimmed. */
export const Cue: React.FC<{ at?: string | number; k?: number; fx?: Fx; out?: string | number; dim?: string | number; lead?: number; block?: boolean; style?: React.CSSProperties; children: React.ReactNode }> =
  ({ at, k, fx = "rise", out, dim, lead, block, style, children }) => {
    const live = !!useBeat(), { fps } = useVideoConfig();
    const pop = fx === "pop" || fx === "drop";
    const p = useCue(at, { k, lead, len: sec(pop ? 0.53 : 0.47, fps), ease: pop ? backOut : undefined });
    const po = useCue(out, { lead: sec(0.07, fps), len: sec(0.33, fps), ease: Easing.in(Easing.cubic) });
    const pd = useCue(dim, { lead: sec(0.07, fps), len: sec(0.47, fps) });
    const gone = out === undefined || !live ? 0 : po, d = dim === undefined || !live ? 0 : pd, q = Math.min(1, p);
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

/** Pure form of Say's timing: the local frame each displayed word lands on (spoken timing when the word counts match,
 *  otherwise spread evenly across the phrase). */
export const sayFrames = (parts: string[], at: string, b: Beat, fps: number): number[] => {
  const t0 = b.srcStart / fps, ws = spoken(at, t0, b), s = ws[0].s, e = ws[ws.length - 1].e;
  return parts.length === ws.length ? ws.map(w => Math.round((w.s - t0) * fps))
    : parts.map((_, j) => Math.round((s + ((e - s) * j) / parts.length - t0) * fps));
};
/** Kinetic text: words appear as the speaker says the phrase (spoken timing when the word counts match). */
export const Say: React.FC<{ text: string; at?: string; size?: number; color?: string; hl?: string[]; hlColor?: string; width?: number; style?: React.CSSProperties }> =
  ({ text, at, size = 110, color = THEME.text, hl = [], hlColor = THEME.accent, width, style }) => {
    const b = useBeat(), { fps } = useVideoConfig(), parts = text.split(" ");
    const fr = b && at ? sayFrames(parts, at, b, fps) : null;
    return <div style={{ fontFamily: THEME.display, fontWeight: 800, fontSize: size, color, lineHeight: 1.08, display: "flex", flexWrap: "wrap", columnGap: size * 0.26, width, ...style }}>
      {parts.map((w, i) => {
        const p = fr && b ? ramp(b.f, fr[i] - sec(0.07, fps), fr[i] + sec(0.23, fps), Easing.out(Easing.cubic)) : 1;
        return <span key={i} style={{ display: "inline-block", opacity: p, transform: `translateY(${(1 - p) * size * 0.35}px)`, filter: p < 1 ? `blur(${(1 - p) * 8}px)` : undefined,
          color: hl.includes(w.replace(/[^\w$%+]/g, "")) ? hlColor : undefined }}>{w}</span>;
      })}
    </div>;
  };

/** A number that counts up from its spoken word over `dur` seconds (0 = lands at once). plain: no thousands separators. */
export const Count: React.FC<{ to: number; from?: number; at?: string | number; dur?: number; prefix?: string; suffix?: string; plain?: boolean }> =
  ({ to, from = 0, at, dur = 0.9, prefix = "", suffix = "", plain }) => {
    const { fps } = useVideoConfig();
    const p = useCue(at, { lead: sec(0.07, fps), len: sec(dur, fps) });
    return <span style={{ fontVariantNumeric: "tabular-nums" }}>{prefix}{Math.round(from + (to - from) * p).toLocaleString("en-US", { useGrouping: !plain })}{suffix}</span>;
  };

/** Typed text across the spoken phrase (spoken: true) or at `cps` characters per second from the cue. */
export const useTyped = (text: string, at: string | number | undefined, o: { cps?: number; spoken?: boolean } = {}) => {
  const b = useBeat(), { fps } = useVideoConfig(), cf = cueFrame(at, 0, b, fps);
  if (!b || cf === null) return text;
  const lead = sec(0.07, fps);
  if (o.spoken && typeof at === "string") {
    const t0 = b.srcStart / fps, ws = spoken(at, t0, b), e = Math.round((ws[ws.length - 1].e - t0) * fps);
    return text.slice(0, Math.round(ramp(b.f, cf - lead, e) * text.length));
  }
  return text.slice(0, Math.max(0, Math.round(((b.f - cf + lead) / fps) * (o.cps ?? 28))));
};

/** The active item breathes after it lands (a small scale pulse on one item, never on a whole graphic). */
export const Pulse: React.FC<{ at?: string | number; amp?: number; children: React.ReactNode }> = ({ at, amp = 0.025, children }) => {
  const b = useBeat(), { fps } = useVideoConfig(), cf = cueFrame(at, 0, b, fps) ?? 0, f = b ? b.f - cf - sec(0.47, fps) : 0;
  const s = b && f > 0 ? 1 + amp * Math.sin((f / fps) * Math.PI * 1.1) * Math.min(1, f / sec(0.5, fps, 1)) : 1;
  return <div style={{ display: "inline-block", transform: `scale(${s})` }}>{children}</div>;
};

/** Children enter one after another from the cue (cascade), `gap` frames apart (default 0.1 s). */
export const Stagger: React.FC<{ at?: string | number; gap?: number; fx?: Fx; style?: React.CSSProperties; children: React.ReactNode[] }> =
  ({ at, gap, fx = "pop", style, children }) => {
    const { fps } = useVideoConfig(), g = gap ?? sec(0.1, fps), lead = sec(0.1, fps);
    return <div style={{ display: "flex", ...style }}>{children.map((c, i) => <Cue key={i} at={at} lead={lead - i * g} fx={fx}>{c}</Cue>)}</div>;
  };

/** One soft light bar passing once across the content on its cue (the key reveal). */
export const Sweep: React.FC<{ at?: string | number; children: React.ReactNode }> = ({ at, children }) => {
  const { fps } = useVideoConfig();
  const p = useCue(at, { lead: 0, len: sec(0.6, fps), ease: Easing.inOut(Easing.cubic) });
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
