/**
 * Every size and timing the runtime uses, in one place. Colours and fonts never live here: they come from the
 * style package (TOKENS, and the optional SHORTS export). These numbers are the neutral fallbacks; a style's
 * SHORTS export may override the caption, hook and end-card values (see look.ts).
 *
 * Pure module: no React, no Remotion. The toolkit imports it for its checks, so the checks and the render
 * always agree.
 */

export const CANVAS = { w: 1080, h: 1920, fps: 30 } as const;

/** The one centred box that clears every platform's buttons: x 90 to 990, y 260 to 1660. */
export const SAFE = { x: 90, y: 260, w: 900, h: 1400 } as const;

/**
 * The card ("split") layout fills the safe box with no empty band: the graphic panel on top (y 260 to 940), a
 * 16 px gap, and the speaker card directly below it down to the safe box bottom (y 956 to 1660). The face sits
 * high in the card, so the fixed caption band (CAPTIONS.y) lies over the card's lower part, at the same y as in
 * every other layout. The tests hold these numbers.
 */
export const LAYOUT = {
  /** Graphic panel on top in the card layout. */
  panel: { x: 90, y: 260, w: 900, h: 680 },
  /** Gap between the panel and the card, px. */
  gap: 16,
  /** Speaker card directly below the panel, down to the bottom of the safe box. */
  card: { x: 90, y: 956, w: 900, h: 704 },
  /** Where the face centre sits in the card, as a fraction of the card height (face high, clear of the captions). */
  cardFaceY: 0.28,
  /** Footage zoom in the card, on top of a cover fit. */
  cardZoom: 1.25,
  /** Full-screen graphic: the safe box above the caption band. */
  graphic: { x: 90, y: 260, w: 900, h: 1020 },
  /** Margin inside a panel: the graphic box is the panel inset by this much, px. Nothing is drawn closer to the edge. */
  slotPad: 60,
  /**
   * A layout change is a clean cut (never an animated resize or a glide of the speaker). It lands this long
   * before the moment's first word, so the graphic's first element is in by the word.
   */
  leadSec: 0.4,
  /** Optional short crossfade at a layout change (style SHORTS.layoutChange: "crossfade"), seconds. */
  crossfadeSec: 0.2,
  /** Crossfade between two moments inside one graphics stretch (no empty frame between them), seconds. */
  momentFadeSec: 0.3,
  /** Panel fade, seconds (the end card and a lone graphic's own entrance). */
  fadeSec: 0.25,
  /** Largest footage zoom the speaker layout may use to keep the face clear of the hook. */
  maxSpeakerZoom: 1.4,
  /** One framing step: a hard cut to a slightly closer framing, at a sentence start or a join. */
  framingStep: 1.06,
} as const;

/**
 * Platform buttons and captions (YouTube Shorts, Reels, TikTok): the bottom ~300 px and the right ~130 px. Nothing
 * important goes below SAFE's bottom (1660) or right of 950: the face stays centred across, the captions end above 1600.
 */
export const PLATFORM = { bottomUi: 1600, rightUi: 950 } as const;

/**
 * The stack structure (plan `structure: "stack"`): hook, retain, reward. The speaker is full screen for the hook,
 * then one smooth move (STACK.moveSec, calm ease, no bounce) carries the footage down into the bottom of the frame,
 * full width and full bleed (x 0 to 1080, y STACK.top to 1920: no margin, no rounded card, no gap), where it stays.
 * The top is the graphics stage (STACK.panel), uncovered as the speaker moves down. The caption band (CAPTIONS.y)
 * lies inside the speaker's window, at the same y as in full screen; the footage is reframed (stackPlacement) so
 * the face sits between the window's top and the caption band. A reward on the speaker moves back once.
 */
export const STACK = {
  /** The speaker window's top at rest: the speaker fills y STACK.top to 1920, edge to edge. */
  top: 1020,
  /** The move between full screen and the stack, seconds (once each way at most). */
  moveSec: 0.7,
  /** Gap between the graphics stage and the speaker window, px (the stage's own margin; the backdrop shows). */
  gap: 24,
  /** The graphics stage: the safe box's width, from its top down to the gap above the speaker window. */
  panel: { x: 90, y: 260, w: 900, h: 736 },
  /**
   * Margin inside the stage, px: the stack's graphic box is the stage less this on every side (852x688). Smaller
   * than the split layout's (LAYOUT.slotPad): the stage is already inside the safe box, and a phone's top half is
   * used whole.
   */
  slotPad: 24,
  /** The face box keeps at least this far below the window's top, and this far above the caption band, px. */
  facePad: 40,
  /** The speaker's preferred zoom in the window, tried first so every short of a series shows the speaker at one size. */
  zoom: 1.3,
  /**
   * When no zoom fits the face with `facePad` (a face a little low in the footage), the pad steps down to this
   * (the head may then sit close to the window's top edge) before the stack gives up. The check uses the same minimum.
   */
  minFacePad: 12,
  /** The face box's bottom sits at least this far above the caption band's top, px (the placement and the check share it). */
  captionPad: 1,
  /** Largest footage zoom the reframing may use. */
  maxZoom: 2,
  /** The graphics give way to the thumbnail end card over this long, seconds. */
  endFadeSec: 0.4,
} as const;

/** The face box, as fractions of the footage height (a head and chin in a medium talking-head shot). */
export const FACE_BOX = { w: 0.24, h: 0.32 } as const;

export const CAPTIONS = {
  size: 62,
  weight: 800,
  font: "body" as "body" | "display",
  edge: "shadow" as "shadow" | "plate" | "none",
  /** Widest a caption line may be, px. */
  maxWidth: 860,
  /**
   * The one caption position for the whole short, the same in every layout: the line's centre y, centred
   * across the frame. Its band (CAPTIONS.band) lies in the lower part of the safe box, below the face in the
   * full-screen framing and over the lower part of the speaker card in the split layout.
   */
  y: 1500,
  /** The band the caption may occupy (a shrunk line or a plate included), px. */
  band: { top: 1440, bottom: 1560 },
  /** Smallest scale the runtime may shrink a caption to before the check fails it. */
  minScale: 0.82,
  lineHeight: 1.2,
  maxWords: 4,
  /** A pause this long starts a new caption page, seconds. */
  breakGap: 0.35,
  /** Longest a page stays up after its last word when no page follows, seconds. */
  tailSec: 0.3,
} as const;

export const HOOK = {
  size: 64,
  plate: true,
  /** Seconds the hook stays when nothing else needs the top (-1: until the first graphic). */
  holdSec: 3.2,
  /** Gap kept between the hook leaving and the first panel entering, seconds. */
  clearSec: 0.3,
  settleAfterSec: 0,
  settleScale: 1,
  top: SAFE.y + 16,
  lineHeight: 1.18,
  maxLines: 2,
} as const;

export const END = {
  mode: "loop" as "loop" | "cta" | "thumbnail" | "note",
  /** Seconds the call to action or the end card stays at the end, over the speaker's last words. */
  ctaSec: 2.6,
  /** The end card's line when the settings give none. */
  thumbnailLine: "Watch the full video",
  /** The thumbnail spans this share of the panel's width (16:9). */
  thumbnailWidth: 0.9,
  /**
   * The note ending (end.mode "note"): no end card and no thumbnail; the last graphic stays, and one very small,
   * quiet line (the style's muted colour, a tiny arrow pointing down to the description) fades in for the last `noteSec`. It sits right-aligned at
   * x `noteRight`, at the bottom of the graphics stage in a stack (just above the speaker) or just above the caption
   * band full screen, because the frame's true bottom right is under the platforms' buttons. `noteSize` is the one
   * text allowed under LIMITS.minTextPx.
   */
  noteLine: "Watch full \u00b7 link in description",
  noteSec: 4,
  noteSize: 28,
  noteRight: 950,
  noteFadeSec: 0.6,
  /**
   * The close. Every short ends with a real tail: the last piece runs on past its last word with the speaker's own
   * footage (and the lip-sync shift of that piece) for `tailSec` (settings end.tail_s, at most `tailMaxSec`), but
   * stops at least `tailGuardSec` before the next sound or word in the source. The sound fades out over the last
   * `soundFadeSec` (end.sound_fade_s) and the whole frame eases to the stage colour over the last `fadeSec`
   * (end.fade_s; not on a loop, whose replay is the close). The last caption page clears before that fade.
   */
  tailSec: 1.0,
  tailMaxSec: 1.2,
  tailGuardSec: 0.15,
  soundFadeSec: 0.5,
  fadeSec: 0.35,
  /** The "ending settles" check: the last word ends at least this long before the end (unless the source had no room). */
  settleSec: 0.6,
  /** The reward (the last thing landing on screen) stays at least about this long before the end, seconds (warning). */
  rewardHoldSec: 1,
} as const;

/**
 * Sizes for drawn graphics, px at 1080x1920 (graphics get them as props.sizes): a moderate, consistent scale.
 * One scale and one baseline per short: every size is a multiple of `unit` or sits on its baseline.
 */
export const GRAPHIC_SIZES = {
  /** Key numbers ("38%", "5 in 100"): hero numbers 110 to 150, a hero word at most 96. */
  keyNumber: 120,
  /** Secondary numbers and short headings. */
  number: 72,
  /** Headings and titles over a graphic: like a label, 40 to 56, never hero size. */
  heading: 48,
  /** Labels: 36 to 44 px, never smaller than 36. */
  label: 40,
  /** Icons and pictograms: 72 to 112. */
  icon: 112,
  /** Margin inside the panel, px (LAYOUT.slotPad: the box already has it). */
  margin: 60,
  /** Gap between related elements, px. */
  gap: 32,
  /** The baseline unit: positions and sizes snap to multiples of it. */
  unit: 8,
} as const;

/**
 * Pace: something changes on screen at least this often, seconds. The opening may run to `hookGapSec` while the
 * hook title is up the whole time (a long hook line in a stack has no sentence start for a framing step).
 */
export const PACE = { targetGapSec: 4, maxGapSec: 5, hookGapSec: 6 } as const;

/** Layout limits. */
export const LIMITS = {
  /** A full-screen graphic lasts at most this long, seconds. */
  graphicMaxSec: 4.5,
  /** The speaker stays full screen at most about this long in a row before `apply` suggests a graphic moment (warning), seconds. */
  speakerMaxSec: 15,
  /** The speaker stays small in the card at most this long, seconds. */
  cardMaxSec: 12,
  /** No panel shows before this time (the cut lands LAYOUT.leadSec before the word), so the hook owns the opening. */
  firstPanelSec: 1.4,
  /** A graphic moment lasts at least about this long, seconds (warning). */
  momentMinSec: 3,
  /** The speaker is not full screen for at most this share of the short (warning): mostly the speaker. */
  notFullShareMax: 0.5,
  /** Graphic moments per short: the light default. */
  momentsMin: 1,
  momentsMax: 3,
  /** In the stack structure the graphics carry the whole retain and reward: up to this many moments. */
  stackMomentsMax: 6,
  /** Balance: a built graphic's content covers between these shares of its panel (not empty, not crowded). */
  balanceMin: 0.35,
  balanceMax: 0.65,
  /** Balance: the content's centre sits within this share of the panel's width (x) and height (y) of the centre. */
  centreX: 0.08,
  centreY: 0.12,
  /** At most this many layout changes per 30 s (warning): one graphics stretch, not in-out-in-out. */
  changesPer30s: 2,
  /** Card moments closer than this share one graphics stretch: the speaker card stays put, seconds. */
  joinGapSec: 4,
  /** Full-screen b-roll: each shot this long (warning outside), seconds. */
  brollMinSec: 2,
  brollMaxSec: 4,
  /** B-roll covers at most this share of the short (error). */
  brollShareMax: 0.3,
  /** Full-screen b-roll shots per short (warning past it; one more past LIMITS.longShortSec). They do not count as graphic moments or layout changes. */
  brollShotsMax: 2,
  /** B-roll framing: the most a shot zooms in on its focus, and the most a dark clip's brightness is lifted. */
  brollZoomMax: 1.6,
  brollLiftMax: 0.3,
  /**
   * Past this length (seconds) the light limits cannot all hold with spread-out content. The one-stretch rule
   * gives way first: a second graphics stretch is allowed (the change budget is at least 4). The card stretch's
   * length, the b-roll share and "mostly the speaker" still hold.
   */
  longShortSec: 55,
  /** Below this bounding-box area, or this share of cells, a panel counts as empty (the panel-never-empty check). */
  emptyArea: 0.04,
  openCells: 0.12,
  /**
   * The main element: from about 0.5 s after the panel opens, at least this share of the box is solid drawing,
   * pixels with ink all around them within LIMITS.solidPx (bars, cells, icons, a big number), not only labels,
   * axes or thin lines.
   */
  openSolid: 0.003,
  solidPx: 6,
  /** Smallest text a graphic may draw, px at 1080 wide (the text-size check; labels aim for 40 and up). */
  minTextPx: 36,
  /**
   * Largest text a graphic may draw, px at 1080 wide: a hero number 110 to 150 px (a hero word at most 96, a title
   * like a label, 40 to 56). A literal font size above it fails the "graphic sizes" check (an error in a stack).
   */
  maxTextPx: 150,
  /**
   * One object (a card, a phone, a calendar, a form, an icon) takes at most this share of the graphic box's width
   * and height: stage usage comes from the composition's spread, never from scaling one thing up. The "object size"
   * check measures each solid connected shape of strong ink on the built render; a thin bar or track (under
   * objectBar of the other side) and a full-width backdrop (objectBackdrop of the width or more) are exempt, and so is
   * an outline or a chart (less than objectFill of its bounding box inked).
   */
  objectMaxW: 0.6,
  objectMaxH: 0.5,
  objectBar: 0.25,
  objectBackdrop: 0.9,
  objectFill: 0.5,
  /** The object caps are "about": the check flags a shape only this far past one. */
  objectTol: 0.03,
  /**
   * Stage usage: once built, the clearly visible content (ink at least LIMITS.strongInk from the stage colour, so
   * faint placeholder shapes do not count) spans at least this share of the panel's width and height.
   */
  usageW: 0.7,
  usageH: 0.5,
  strongInk: 100,
  /** The main element is in by this long after the panel's first frame, seconds. */
  mainInSec: 0.5,
  /**
   * A waiting shape (a placeholder for what is still to come) is quiet, never invisible: a literal opacity under
   * this on a drawn shape is flagged by the "waiting shapes visible" check (warning).
   */
  minWaitOpacity: 0.35,
  /** Text in a filled or bordered box (a card, a chip, a button) keeps at least this much padding, px (the "text padding" check). */
  textPadPx: 16,
} as const;

/**
 * Joins between pieces and tightened pauses (kit/cut.ts snapEdges, joinFades, planHolds). Levels are dB over the
 * room's floor (a low percentile of the clip's sound): an edge is quiet under quietInDb (a cut-in) or quietOutDb
 * (a cut-out), and still cuts through sound at loudDb or more. The fades: quietFadeSec where the edge is quiet
 * (settings maker.join_fade_s), tightFadeSec where a word sits right at the cut. The picture: a dissolve of
 * dissolveFrames (settings maker.join: "cut" or "dissolve:N"), the outgoing frame held under the incoming span's
 * first frames (no word moves), never during the stack's move or over black frames; a black stretch in the footage
 * shorter than blackHoldSec gets the nearest clear frame held over it.
 */
export const JOINS = {
  backFrames: 4,
  aheadFrames: 6,
  outFrames: 8,
  quietInDb: 18,
  quietOutDb: 20,
  loudDb: 24,
  onsetDb: 6,
  /** Without quiet in reach, an edge moves to the quietest frame only when that is at least this much quieter, dB. */
  gainDb: 3,
  /** The room's floor is never taken above this, dBFS. */
  floorMaxDb: -55,
  /** Levels under this are digital silence (an edit's muted gaps), never the room, dBFS. */
  digitalSilenceDb: -80,
  quietFadeSec: 0.05,
  tightFadeSec: 0.012,
  dissolveFrames: 4,
  blackLuma: 8,
  blackHoldSec: 1,
} as const;

/** Draft renders: scale of 1080x1920 (720x1280), so reviews see real quality. */
export const DRAFT_SCALE = 2 / 3;

/** Render quality: finals one encode from the source footage at high quality; drafts lighter. */
export const RENDER = {
  final: { crf: 14, preset: "slow", imageFormat: "png" as const },
  draft: { crf: 20, preset: "veryfast", imageFormat: "jpeg" as const, jpegQuality: 92 },
} as const;

/**
 * Sound under the speech: one music track per short and a few soft sound effects (references/sound.md). Levels are
 * relative to the speech (the cut is normalised to the settings' audio.lufs): the kit measures each file and sets
 * its gain so it sits that far under the speech. Settings `sound.*` override these defaults.
 */
export const SOUND = {
  /** The music's level under the speech while words are said, dB (the bed). Aim 18 to 22 dB under. */
  musicDb: -20,
  /** The music bed's allowed range under the speech, dB (outside it: a lint warning). */
  musicDbRange: [-26, -16] as readonly [number, number],
  /** How much the music rises in a pause (no word for at least `liftGapSec`), dB. */
  liftDb: 4,
  /** A pause at least this long lifts the music; shorter gaps between words stay ducked (no pumping). */
  liftGapSec: 0.6,
  /** The duck and lift ramps, seconds: the music is down by the time a word starts. */
  rampSec: 0.3,
  /** The music's fade-in at the start, seconds (0 for an energetic hook that hits from the first frame). */
  fadeInSec: 0.4,
  fadeInMaxSec: 2,
  /** A track shorter than the short loops back to its start with an equal-power crossfade this long, seconds. */
  loopXfadeSec: 1,
  /**
   * A sound effect's level under the speech, dB (from the file's loudest 400 ms). The order is the speech first, the
   * music second, the sound effects third: an effect's loudest moment sits at least `sfxUnderMusicDb` under the music
   * bed, so it is felt rather than heard over the voice. Soft is -24 to -32.
   */
  sfxDb: -28,
  sfxDbRange: [-32, -24] as readonly [number, number],
  sfxUnderMusicDb: 4,
  /** Every sound effect is softened before use: its top end eased (no sharp click or hiss), its attack rounded. */
  sfxSoften: "highshelf=f=4500:g=-8,lowpass=f=9000,afade=t=in:d=0.012",
  /** At most about one sound effect per this many seconds (a warning when two are closer). */
  sfxMinGapSec: 3,
  /** The proposal stays purposeful: about one sound effect per this many seconds on average (at least two). */
  proposeEverySec: 6,
  /** Two sound effects closer than this are "two at once" (an error). */
  sfxClashSec: 0.5,
  /** No sound effect over the hook's first words: this many words from the start. */
  hookClearWords: 3,
  /** No sound effect on the payoff words, nor this long before them, seconds. */
  payoffGuardSec: 0.25,
  /** The "speech on top" check: the music under the speech during words, dB (error under `marginErrorDb`, warning outside the range). */
  marginDb: [16, 28] as readonly [number, number],
  marginErrorDb: 12,
} as const;
