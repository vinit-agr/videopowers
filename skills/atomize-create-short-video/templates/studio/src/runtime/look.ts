/**
 * The look of the runtime's own parts (stage, captions, hook title, end card), resolved from the style package:
 * TOKENS (required, the repo's BaseTokens) and the optional SHORTS export. Anything SHORTS leaves out falls back
 * to TOKENS, then to defaults.ts. Pure module: the toolkit resolves the same look for its checks.
 *
 * SHORTS (all optional):
 *   captions: { font: "display"|"body", size, weight, edge: "shadow"|"plate"|"none", maxWordsPerLine, color, active,
 *               mode: "karaoke"|"keywords" }   karaoke (default): white text, the word being spoken in `active`
 *               (else highlight.good, else TOKENS.highlight); keywords: the plan's highlights only, no karaoke
 *   hook:     { plate: boolean, size, settleAfterSec, settleScale, holdSec }
 *   endCard:  { mode: "card"|"plain" }   how the call to action is drawn (never a dim layer over the speaker)
 *   highlight:{ good, bad, policy: "key-payoff"|"payoff" }   bad: the colour for a cost or loss (else plain ink)
 *   backdrop: "plain"|"grid"|{ css }, gridCell   { css }: a CSS background (a gradient) the runtime draws over the
 *             whole stage, edge to edge; TOKENS.stage stays the flat fallback (the checks' and the end fade's colour)
 *   layoutChange: "cut"|"crossfade"   a layout change is a clean cut (default) or a short crossfade
 */
import { CAPTIONS, HOOK } from "./defaults";

export interface BaseTokensLike {
  name: string;
  stage: string;
  panel: string;
  panelBorder: string;
  ink: string;
  muted: string;
  accent: string;
  highlight: string;
  radius: number;
  strokeWidth: number;
  shadow: string;
  fonts: { display: string; displayWeight: number; body: string; hand?: string };
  motion: { enterSec: number; drawSec: number; annotationDelaySec: number };
}

export type Look = {
  name: string;
  neutral: boolean;
  stage: string;
  panel: string;
  panelBorder: string;
  ink: string;
  muted: string;
  accent: string;
  radius: number;
  strokeWidth: number;
  shadow: string;
  fonts: { display: string; displayWeight: number; body: string };
  motion: { enterSec: number; drawSec: number; annotationDelaySec: number };
  good: string;
  bad: string | null;
  policy: "key-payoff" | "payoff";
  captions: {
    family: string; size: number; weight: number; edge: "shadow" | "plate" | "none"; maxWords: number; color: string;
    /** The colour of the word being spoken (karaoke). */
    active: string;
    /** karaoke: the spoken word lit, nothing else coloured. keywords: only the plan's highlights coloured. */
    mode: "karaoke" | "keywords";
  };
  hook: { family: string; weight: number; size: number; plate: boolean; settleAfterSec: number; settleScale: number; holdSec: number };
  endCard: { mode: "card" | "plain" };
  backdrop: "plain" | "grid";
  /** A CSS background drawn over the whole stage (SHORTS.backdrop { css }), or null: the flat stage colour. */
  backdropCss: string | null;
  gridCell: number;
  /** A layout change: a clean cut, or a short crossfade (LAYOUT.crossfadeSec). Never an animated resize. */
  layoutChange: "cut" | "crossfade";
};

type AnyRec = Record<string, any>;

export function resolveLook(tokens: BaseTokensLike, shorts: AnyRec | undefined | null, neutral = false): Look {
  const s: AnyRec = shorts || {};
  const c: AnyRec = s.captions || {};
  const h: AnyRec = s.hook || {};
  const hl: AnyRec = s.highlight || {};
  const fam = (k: unknown) => (k === "display" ? tokens.fonts.display : tokens.fonts.body);
  const capFont = c.font === "display" || c.font === "body" ? c.font : CAPTIONS.font;
  const edge = ["shadow", "plate", "none"].includes(c.edge) ? c.edge : CAPTIONS.edge;
  return {
    name: tokens.name,
    neutral,
    stage: tokens.stage,
    panel: tokens.panel,
    panelBorder: tokens.panelBorder,
    ink: tokens.ink,
    muted: tokens.muted,
    accent: tokens.accent,
    radius: tokens.radius,
    strokeWidth: tokens.strokeWidth,
    shadow: tokens.shadow,
    fonts: { display: tokens.fonts.display, displayWeight: tokens.fonts.displayWeight, body: tokens.fonts.body },
    motion: tokens.motion,
    good: typeof hl.good === "string" ? hl.good : tokens.highlight,
    bad: typeof hl.bad === "string" ? hl.bad : null,
    policy: hl.policy === "payoff" ? "payoff" : "key-payoff",
    captions: {
      family: fam(capFont),
      size: num(c.size, CAPTIONS.size),
      weight: num(c.weight, capFont === "display" ? tokens.fonts.displayWeight : CAPTIONS.weight),
      edge,
      maxWords: Math.max(1, Math.min(CAPTIONS.maxWords, num(c.maxWordsPerLine ?? c.maxWords, CAPTIONS.maxWords))),
      color: typeof c.color === "string" ? c.color : CAPTION_WHITE,
      active: typeof c.active === "string" ? c.active : typeof hl.good === "string" ? hl.good : tokens.highlight,
      mode: c.mode === "keywords" ? "keywords" : "karaoke",
    },
    hook: {
      family: tokens.fonts.display,
      weight: tokens.fonts.displayWeight,
      size: num(h.size, HOOK.size),
      plate: typeof h.plate === "boolean" ? h.plate : HOOK.plate,
      settleAfterSec: num(h.settleAfterSec, HOOK.settleAfterSec),
      settleScale: num(h.settleScale, HOOK.settleScale),
      holdSec: num(h.holdSec, HOOK.holdSec),
    },
    endCard: { mode: s.endCard?.mode === "plain" ? "plain" : "card" },
    backdrop: s.backdrop === "grid" ? "grid" : "plain",
    backdropCss: s.backdrop && typeof s.backdrop === "object" && typeof s.backdrop.css === "string" && s.backdrop.css.trim() ? s.backdrop.css.trim() : null,
    gridCell: num(s.gridCell, 72),
    layoutChange: s.layoutChange === "crossfade" ? "crossfade" : "cut",
  };
}

/** Caption text when the style names no caption colour: white. */
export const CAPTION_WHITE = "#ffffff";

function num(v: unknown, d: number): number {
  return typeof v === "number" && Number.isFinite(v) ? v : d;
}

/** The plain neutral look used when the workspace names no style package. */
export const NEUTRAL: BaseTokensLike = {
  name: "neutral",
  stage: "#141518",
  panel: "#20222a",
  panelBorder: "transparent",
  ink: "#f2f2f4",
  muted: "#a3a6b4",
  accent: "#8fb3ff",
  highlight: "#ffd54d",
  radius: 28,
  strokeWidth: 3,
  shadow: "rgba(0,0,0,0)",
  fonts: {
    display: "'Helvetica Neue', Arial, sans-serif",
    displayWeight: 800,
    body: "'Helvetica Neue', Arial, sans-serif",
  },
  motion: { enterSec: 0.5, drawSec: 1.0, annotationDelaySec: 0.45 },
};
