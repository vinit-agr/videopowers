/**
 * The data one short is rendered from: src/shorts/<id>/data.json, written by the toolkit (`apply`), never by
 * hand. All times are frames on the short's own timeline (30 fps).
 */

/**
 * speaker: full screen. card: the split layout (graphic panel on top, speaker card below). graphic: a full-screen
 * drawn graphic. broll: full-screen footage over the speaker's voice. stack: the stack structure's split (graphics
 * stage on top, the speaker full width and full bleed in the bottom), entered and left by one smooth move.
 */
export type LayoutName = "speaker" | "card" | "graphic" | "broll" | "stack";
export type Tone = "good" | "bad" | null;

export type Rect = { x: number; y: number; w: number; h: number };

export type Seg = { layout: LayoutName; from: number; to: number; moment?: string };

export type WordT = { w: string; from: number; to: number };

export type CaptionWord = { text: string; from: number; to: number; tone: Tone };
export type CaptionPage = { from: number; to: number; words: CaptionWord[]; text: string; width: number };

export type Moment = {
  id: string;
  /**
   * "card": graphic on top, speaker in a card below. "graphic": full-screen graphic. "broll": full-screen footage.
   * "stack": on the stack's stage; with `media`, its footage fills the whole top above the speaker's window.
   */
  layout: "card" | "graphic" | "broll" | "stack";
  from: number;
  to: number;
  /**
   * First frame its panel shows (the graphic's local frame 0): the layout change, LAYOUT.leadSec before the first
   * word, for a moment that opens a stretch; for a later moment in the same graphics stretch, the end of the moment
   * before it (the two crossfade). Missing in older data: `from`.
   */
  open?: number;
  idea: string;
  /** Build steps: a key per step, landing on its spoken word (frame). */
  builds: Record<string, number>;
  /** Every text the graphic shows; numbers here must be said in the clip. */
  text: string[];
  /** Shown texts in a highlight colour, by text: "good", "bad" or "plain" (the plan's checked `tones`). Missing: none. */
  tones?: Record<string, "good" | "bad" | "plain">;
  /**
   * Real logos or screenshots shown, only when the speaker names them. `src`: the file's public path in the studio
   * (`apply` copies it to public/shorts/<id>/named/), drawn with the runtime's <Logo name="..." height={..} />.
   */
  named: { name: string; file: string; source: string; src?: string }[];
  /**
   * A b-roll file instead of a drawn graphic (public path), with the first frame used in the file. Framing:
   * `focus` (fractions of the source, 0.5 0.5 the centre) kept in the crop, `zoom` (1 to 2) on that point, `lift`
   * (a gentle brightness lift for a very dark clip, 0 to 0.3), and the source's size `w`, `h` when known.
   */
  media: {
    src: string; trimBefore: number; credit: string;
    focus?: { x: number; y: number } | null; zoom?: number; lift?: number; w?: number; h?: number;
  } | null;
};

/** A sound effect: its public path, the frame it starts on, its linear volume (measured to sit under the speech), its role and credit. */
export type Sfx = { src: string; at: number; volume: number; credit: string; role?: string };

/**
 * The short's one music track (references/sound.md). It plays the whole short from `trim` (frames into the file),
 * looping back to the file's start with an equal-power crossfade of `xfade` frames when the file is shorter than
 * the short. Its gain is `bed` (linear) while words are said (the `speech` stretches, frames) and `lift` in the
 * pauses, with `ramp`-frame ramps (down before a word starts); it fades in over `fadeIn` frames and out over the
 * last `fadeOut` frames, reaching silence on the last frame.
 */
export type Music = {
  src: string;
  file: string;
  source: "long-video" | "library" | "generated";
  mood: string;
  credit: string;
  trim: number;
  /** The file's length in frames (0: unknown, no loop). */
  fileFrames: number;
  bed: number;
  lift: number;
  fadeIn: number;
  fadeOut: number;
  ramp: number;
  xfade: number;
  speech: [number, number][];
};

export type ShortData = {
  id: string;
  fps: number;
  width: number;
  height: number;
  durationInFrames: number;
  video: { src: string; w: number; h: number };
  face: { x: number; y: number };
  /** Full-layout framing: zoom on top of a cover fit, and the highest the face box may reach (clear of the hook). */
  speaker: { zoom: number; minFaceTop: number };
  hook: { text: string; accent: string; from: number; to: number; lines: string[] };
  layouts: Seg[];
  moments: Moment[];
  framing: { at: number; zoom: number }[];
  pages: CaptionPage[];
  sfx: Sfx[];
  /** The one music track (missing or null: none). */
  music?: Music | null;
  /**
   * loop: nothing added, the framing back to the first. cta: a line in the top zone. thumbnail: an end card
   * stretch (layout segment with moment "end") showing `image` (public path) and `line` above the speaker card.
   */
  end: {
    mode: "loop" | "cta" | "thumbnail" | "note"; from: number; line: string; sub: string; image?: string;
    /** The close: the whole frame eases to the stage colour over the last `fade` frames (0 or missing: none, as on a loop). */
    fade?: number;
  };
  /**
   * The plan's structure. classic (missing): clean cuts between few layouts. stack: hook full screen, one move into
   * the bottom, graphics on top for the retain; reward "graphics" stays in the stack to the end, "speaker" moves back once.
   */
  structure?: { type: "classic" | "stack"; reward: "graphics" | "speaker" };
  /** The graphics' motion: calm (default) or playful (soft springs, staggers, idle motion; motion.ts). */
  motion?: "calm" | "playful";
  /** How a layout change looks: a clean cut (crossfade 0) or a short crossfade of `crossfade` frames. Missing: a cut. */
  change?: { crossfade: number };
  /**
   * The picture straight from the source footage, for the final (one encode from source): the footage's public
   * path and, per span of the short, where it starts in the footage (seconds, lip-sync shift included).
   */
  source?: { src: string; w: number; h: number; spans: { out: number; frames: number; at: number }[] } | null;
  /**
   * Picture holds from the cut, drawn over the speaker in every render (drafts and the final from source): a
   * still of the cut (`src`, public path) shown over [from, to). A join's dissolve (`fade`) fades the outgoing
   * frame out over the incoming span's first frames (never during the stack's move); a hold over a short black
   * stretch in the footage stays opaque.
   */
  holds?: { from: number; to: number; src: string; fade: boolean }[];
  words: WordT[];
};
