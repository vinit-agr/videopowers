/**
 * Playful motion as small components for graphics (re-exported by slot.ts), built on motion.ts. Each takes the
 * graphic's local `frame` and the local frame its word lands on (`at("phrase")`, or `wordFrames("phrase")` for
 * text), so every step lands on its word. Two things at most start at once (a cascade counts as one); a settled
 * item rests, and only one item at a time may pulse (never text).
 *
 *   <Pop frame={frame} at={at("a form")}><FormIcon /></Pop>
 *   <Words frame={frame} text="Nobody calls back" at={wordFrames("nobody calls back")} size={sizes.heading} />
 *   <Typewriter frame={frame} text="Can I come in today?" from={at("can I")} to={at("today") + 10} />
 */
import React from "react";
import { staticFile } from "remotion";
import { caret, cascade, pop, pulse, rise, spreadFrames, stepBack, sweep, typed, wordRise } from "./motion";

type Div = React.CSSProperties;

/** An object popping in on its word (scale 0.4 to 1 with a back overshoot). */
export const Pop: React.FC<{ frame: number; at: number; style?: Div; children: React.ReactNode }> = ({ frame, at, style, children }) => {
  const p = pop(frame, at);
  return <div style={{ display: "inline-block", transform: `scale(${p.scale})`, opacity: p.opacity, transformOrigin: "50% 60%", ...style }}>{children}</div>;
};

/** Text or a card rising into place on its word. */
export const Rise: React.FC<{ frame: number; at: number; style?: Div; children: React.ReactNode }> = ({ frame, at, style, children }) => {
  const r = rise(frame, at);
  return <div style={{ transform: `translateY(${r.y}px) scale(${r.scale})`, opacity: r.opacity, transformOrigin: "50% 60%", ...style }}>{children}</div>;
};

/**
 * Kinetic text: each word rises with a blur on its own spoken word (`at`: the frames from wordFrames, spread
 * across the phrase when the counts differ). `lit` words take `litColor` (only the good part, never the whole line).
 */
export const Words: React.FC<{
  frame: number; text: string; at: number[]; size: number; color?: string; font?: string; weight?: number;
  lit?: string[]; litColor?: string; style?: Div;
}> = ({ frame, text, at, size, color, font, weight, lit = [], litColor, style }) => {
  const parts = text.split(/\s+/).filter(Boolean);
  const fr = spreadFrames(parts.length, at);
  const on = new Set(lit.map((w) => w.toLowerCase()));
  return (
    <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "center", columnGap: size * 0.26, fontSize: size, color, fontFamily: font, fontWeight: weight, lineHeight: 1.12, ...style }}>
      {parts.map((w, i) => {
        const r = wordRise(frame, fr[i], size);
        return (
          <span key={i} style={{ display: "inline-block", transform: `translateY(${r.y}px)`, opacity: r.opacity, filter: r.blur > 0.05 ? `blur(${r.blur}px)` : undefined,
            color: on.has(w.replace(/[^\w%$'-]/g, "").toLowerCase()) ? litColor : undefined }}>{w}</span>
        );
      })}
    </div>
  );
};

/** Typed text for a chat bubble or a field: types in across [from, to) (the spoken phrase) with a blinking caret while typing. */
export const Typewriter: React.FC<{ frame: number; text: string; from: number; to?: number; size: number; caretColor?: string; style?: Div }> = ({ frame, text, from, to, size, caretColor = "currentColor", style }) => {
  const shown = typed(text, frame, from, to ?? null);
  const typing = frame >= from && shown.length < text.length;
  return (
    <span style={{ fontSize: size, ...style }}>
      {shown}
      {typing && caret(frame) ? <span style={{ display: "inline-block", width: Math.max(3, size * 0.08), height: size, background: caretColor, marginLeft: 4, verticalAlign: "middle" }} /> : null}
      {/* the rest keeps its room, so the bubble does not grow while typing */}
      <span style={{ visibility: "hidden" }}>{text.slice(shown.length)}</span>
    </span>
  );
};

/** A soft light bar sweeping once across the payoff on its word (at most once per moment). */
export const Sweep: React.FC<{ frame: number; at: number; style?: Div; children: React.ReactNode }> = ({ frame, at, style, children }) => {
  const x = sweep(frame, at);
  return (
    <div style={{ position: "relative", display: "inline-block", overflow: "hidden", ...style }}>
      {children}
      {x !== null ? <div style={{ position: "absolute", top: "-6%", bottom: "-6%", left: `${x}%`, width: "12%", pointerEvents: "none", mixBlendMode: "screen",
        background: "linear-gradient(90deg, rgba(255,255,255,0), rgba(255,255,255,0.35), rgba(255,255,255,0))", filter: "blur(6px)" }} /> : null}
    </div>
  );
};

/** A gentle pulse on the one active item after it lands (an icon, a tile, a chip; never a text block). */
export const Pulse: React.FC<{ frame: number; at: number; fps?: number; style?: Div; children: React.ReactNode }> = ({ frame, at, fps = 30, style, children }) => (
  <div style={{ display: "inline-block", transform: `scale(${pulse(frame, at, fps)})`, ...style }}>{children}</div>
);

/** An earlier item stepping back (blur, a little smaller, quieter) when the next idea lands at `at`; `leave` takes it away. */
export const StepBack: React.FC<{ frame: number; at: number | null; leave?: boolean; to?: number; style?: Div; children: React.ReactNode }> = ({ frame, at, leave, to, style, children }) => {
  if (at === null) return <div style={style}>{children}</div>;
  const s = stepBack(frame, at, leave, to);
  return (
    <div style={{ opacity: s.opacity, filter: s.blur > 0.05 ? `blur(${s.blur}px)` : undefined, transform: `translateY(${s.y}px) scale(${s.scale})`, transformOrigin: "50% 50%", ...style }}>
      {children}
    </div>
  );
};

/** A group cascading in from its word, each item popping `gap` frames after the one before, left to right. */
export const Cascade: React.FC<{ frame: number; at: number; gap?: number; style?: Div; itemStyle?: Div; children: React.ReactNode[] }> = ({ frame, at, gap = 3, style, itemStyle, children }) => (
  <div style={{ display: "flex", ...style }}>
    {children.map((c, i) => <Pop key={i} frame={frame} at={cascade(at, i, gap)} style={itemStyle}>{c}</Pop>)}
  </div>
);

/** A file of the style package's assets/ (public/style/...), for staticFile-free use in graphics. */
export const styleAsset = (rel: string) => staticFile(`style/${rel.replace(/^\/+/, "")}`);

/**
 * An icon shipped as a file in the style package's assets/icons/ (`name` without or with its extension; .svg by
 * default), drawn in one of the look's colours through a mask, 72 to 112 px. Icons are drawings, not logos: a real
 * logo is always <Logo>, in its own colours.
 */
export const Icon: React.FC<{ name: string; size: number; color: string; style?: Div }> = ({ name, size, color, style }) => {
  const url = `url("${styleAsset(`icons/${/\.\w+$/.test(name) ? name : `${name}.svg`}`)}")`;
  return (
    <div style={{ width: size, height: size, background: color, WebkitMaskImage: url, maskImage: url, WebkitMaskSize: "contain", maskSize: "contain",
      WebkitMaskRepeat: "no-repeat", maskRepeat: "no-repeat", WebkitMaskPosition: "center", maskPosition: "center", flexShrink: 0, ...style }} />
  );
};

