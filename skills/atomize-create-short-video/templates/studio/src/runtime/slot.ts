/**
 * The graphic slot API: what a short's graphics.tsx receives. Every graphic is a component per moment id,
 * drawn inside its box (0,0 to box.w,box.h), clipped to it, and timed on spoken words through `at` and `enter`.
 *
 *   export const GRAPHICS: Graphics = {
 *     stage: ({ box, look }) => ...,                   // optional: drawn under every moment of a graphics stretch
 *     g1: ({ box, at, enter, look }) => { const p = enter("2.3%"); ... },
 *     g2: () => <Logo name="Example Corp" height={88} />,   // a named real logo, in its own colours
 *   };
 *
 * Moments in one graphics stretch carry over: the components share positions (constants at the top of the
 * file), the stage persists, and the next moment crossfades in over the last one with no empty frame.
 */
import type React from "react";
import type { GRAPHIC_SIZES } from "./defaults";
import type { Look } from "./look";
import type { Moment, WordT } from "./types";

/** Where a moment sits in its graphics stretch (the moments shown in one stretch of the split layout). */
export type Stretch = {
  /** Moment ids in this stretch, in order. */
  ids: string[];
  /** This moment's place in `ids`. */
  index: number;
  /** The moment before and after in this stretch, or null. */
  prev: string | null;
  next: string | null;
  /** Frame inside the stretch: 0 is the layout change that opened it. */
  frame: number;
};

export type GraphicProps = {
  /** The box to draw in, px: the panel inset by its margin. Keep the composition balanced and centred in it. */
  box: { w: number; h: number };
  /**
   * Frame inside the moment. 0 is the first frame it shows: the layout change for the first moment of a
   * stretch, or the start of its crossfade over the moment before. The first element enters at 0 (`enter(0)`).
   * For the `stage`, frame 0 is the stretch's first frame.
   */
  frame: number;
  fps: number;
  moment: Moment;
  look: Look;
  /** Type and element sizes in px (defaults.GRAPHIC_SIZES): keyNumber, number, heading, label, icon, margin, gap, unit. */
  sizes: typeof GRAPHIC_SIZES;
  /**
   * Local frame of a build key (a word or phrase named in the plan's builds), or of any spoken phrase. A phrase
   * that is never said gives 0 (the first frame): the "graphics phrases are said" check lists those.
   */
  at: (key: string) => number;
  /** 0 to 1 entrance progress, starting on a build key, a phrase or a local frame; calm ease, style timing by default. */
  enter: (keyOrFrame: string | number, sec?: number) => number;
  /**
   * 0 to 1 progress that ENDS on a build key, a phrase or a local frame: it starts `sec` (0.5 s by default) before
   * and reaches 1 on the word's first frame. For a bar or a count that must show its value when it is said.
   */
  landOn: (keyOrFrame: string | number, sec?: number) => number;
  /**
   * A count-up from 0 that reaches `value` on the word that says it (landOn), as text with `decimals` places and
   * thousands separators ("41,000"). The only count-up the checks accept: a count timed from the word lands late.
   */
  countUp: (value: number, keyOrFrame: string | number, decimals?: number, sec?: number) => string;
  /** The clip's words with local frames, for anything else timed on speech. */
  words: WordT[];
  /**
   * The local frame of each word of a spoken phrase (from its first word on), for kinetic text (<Words at=...>);
   * [] when the phrase is never said.
   */
  wordFrames: (phrase: string) => number[];
  /** This moment's place in its graphics stretch, for carry-over from the moment before. */
  stretch: Stretch;
  /**
   * The real logos this moment may show (the plan's `named`, every moment's for the `stage`), each with a ready
   * `src` (a public path for staticFile). Draw one with <Logo name="..." height={88} /> (from this file): the real
   * file in its own colours, its aspect ratio kept, never recoloured.
   */
  named: { name: string; src: string; source: string }[];
};

export type Graphic = React.FC<GraphicProps>;
/** One component per moment id, plus an optional `stage` drawn under every moment of a graphics stretch. */
export type Graphics = Record<string, Graphic>;

export { backOut, calm, caret, cascade, countTo, easeOut, idle, morph, morphRect, pop, progress, pulse, rise, soft, spreadFrames, stagger, stepBack, sweep, typed, wordRise } from "./motion";

export { Cascade, Icon, Pop, Pulse, Rise, StepBack, styleAsset, Sweep, Typewriter, Words } from "./kinetic";

export { phraseFrame } from "./phrase";

export { momentOn, stretchMoments } from "./geometry";

export { Logo, LOGO } from "./logo";
