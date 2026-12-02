/**
 * Where everything sits on every frame. Pure: the runtime draws from stateAt() and the toolkit's checks walk
 * the same function, so a check can never disagree with the render.
 *
 * Rules built in:
 * - Text and graphics stay inside the safe box (defaults.SAFE).
 * - A layout change is a clean cut, or a short crossfade of whole frames when the style asks for one. The speaker
 *   never shrinks, grows or glides between layouts.
 * - Captions have one fixed place for the whole short, the same in every layout (CAPTIONS.y, centred).
 */
import { CANVAS, CAPTIONS, END, FACE_BOX, HOOK, LAYOUT, SAFE, STACK } from "./defaults";
import type { LayoutName, Moment, Rect, Seg, ShortData } from "./types";

export type Placement = { scale: number; x: number; y: number };
export type Src = { w: number; h: number };
export type Face = { x: number; y: number };

export const CANVAS_RECT: Rect = { x: 0, y: 0, w: CANVAS.w, h: CANVAS.h };
export const SAFE_RECT: Rect = { ...SAFE };
export const PANEL: Rect = { ...LAYOUT.panel };
export const CARD: Rect = { ...LAYOUT.card };
export const GRAPHIC: Rect = { ...LAYOUT.graphic };
/** The stack structure: the graphics stage on top, and the speaker's window at rest (full width, full bleed). */
export const STACK_PANEL: Rect = { ...STACK.panel };
export const STACK_WIN: Rect = { x: 0, y: STACK.top, w: CANVAS.w, h: CANVAS.h - STACK.top };

export const bottom = (r: Rect) => r.y + r.h;
export const right = (r: Rect) => r.x + r.w;

export function intersects(a: Rect, b: Rect, pad = 0): boolean {
  return a.x < right(b) + pad && right(a) + pad > b.x && a.y < bottom(b) + pad && bottom(a) + pad > b.y;
}

export function inside(inner: Rect, outer: Rect, tol = 0.5): boolean {
  return inner.x >= outer.x - tol && inner.y >= outer.y - tol && right(inner) <= right(outer) + tol &&
    bottom(inner) <= bottom(outer) + tol;
}

export function inset(r: Rect, d: number): Rect {
  return { x: r.x + d, y: r.y + d, w: Math.max(0, r.w - 2 * d), h: Math.max(0, r.h - 2 * d) };
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** Calm ease in and out (cubic), never past 1: no bounce. */
export const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** Cover `win` with the footage at `zoom`, the face centre at (targetX, targetY) where the footage allows. */
export function cover(win: Rect, src: Src, face: Face, zoom: number, targetX: number, targetY: number): Placement {
  const scale = Math.max(win.w / src.w, win.h / src.h) * zoom;
  const fw = src.w * scale;
  const fh = src.h * scale;
  const x = clamp(targetX - face.x * fw, right(win) - fw, win.x);
  const y = clamp(targetY - face.y * fh, bottom(win) - fh, win.y);
  return { scale, x, y };
}

/** The face box on screen for a placement. */
export function faceBox(p: Placement, src: Src, face: Face): Rect {
  const h = FACE_BOX.h * src.h * p.scale;
  const w = FACE_BOX.w * src.h * p.scale;
  const cx = p.x + face.x * src.w * p.scale;
  const cy = p.y + face.y * src.h * p.scale;
  return { x: cx - w / 2, y: cy - h / 2, w, h };
}

/** Full-screen speaker: face centred across, kept below minFaceTop (clear of the hook). */
export function speakerPlacement(src: Src, face: Face, zoom: number, minFaceTop: number): Placement {
  const scale = Math.max(CANVAS.w / src.w, CANVAS.h / src.h) * zoom;
  const fh = src.h * scale;
  const natural = (CANVAS.h - fh) / 2 + face.y * fh;
  const half = (FACE_BOX.h * src.h * scale) / 2;
  const cy = Math.max(natural, minFaceTop + half);
  return cover(CANVAS_RECT, src, face, zoom, CANVAS.w / 2, cy);
}

export function cardPlacement(src: Src, face: Face, zoom = 1): Placement {
  return cover(CARD, src, face, LAYOUT.cardZoom * zoom, CARD.x + CARD.w / 2, CARD.y + LAYOUT.cardFaceY * CARD.h);
}

/** The smallest zoom (up to maxSpeakerZoom) that keeps the face box below minFaceTop in the full layout. */
export function speakerZoomFor(src: Src, face: Face, minFaceTop: number): number {
  for (let z = 1; z <= LAYOUT.maxSpeakerZoom + 1e-9; z += 0.01) {
    const p = speakerPlacement(src, face, z, minFaceTop);
    if (faceBox(p, src, face).y >= minFaceTop - 0.5) return Math.round(z * 100) / 100;
  }
  return LAYOUT.maxSpeakerZoom;
}

/**
 * The speaker in the stack's window (STACK_WIN), reframed so the face box sits between the window's top and the
 * caption band: the zoom nearest STACK.zoom (up first, then down to 1) where it fits, so the speaker is the same size
 * in every short of a series whenever the footage allows; the face centred across. `fits` is false when
 * no zoom fits (the face too low in the footage): the stack check fails and the classic structure is the fallback.
 */
/** The zooms the stack tries, in order: STACK.zoom, then up to STACK.maxZoom, then down to 1. Pure: tested. */
export function stackZooms(): number[] {
  const r = (z: number) => Math.round(z * 100) / 100;
  const out: number[] = [];
  for (let z = STACK.zoom; z <= STACK.maxZoom + 1e-9; z += 0.01) out.push(r(z));
  for (let z = STACK.zoom - 0.01; z >= 1 - 1e-9; z -= 0.01) out.push(r(z));
  return out;
}

export function stackPlacement(src: Src, face: Face): Placement & { zoom: number; fits: boolean; pad: number } {
  const win = STACK_WIN;
  const lowest = CAPTIONS.band.top - STACK.captionPad;
  let best: (Placement & { zoom: number; fits: boolean; pad: number }) | null = null;
  // the preferred top pad first; only when no zoom fits, a smaller one, down to STACK.minFacePad
  for (let pad = STACK.facePad; pad >= STACK.minFacePad; pad -= 4) {
    for (const z of stackZooms()) {
      const half = (FACE_BOX.h * src.h * Math.max(win.w / src.w, win.h / src.h) * z) / 2;
      // the face as low as the caption band allows (more room above the head), never above the window's top pad
      const cy = Math.max(win.y + pad + half, lowest - half);
      const p = cover(win, src, face, z, CANVAS.w / 2, cy);
      const fb = faceBox(p, src, face);
      const fits = fb.y >= win.y + pad - 0.5 && bottom(fb) <= lowest + 0.5;
      if (fits) return { ...p, zoom: Math.round(z * 100) / 100, fits, pad };
      if (!best) best = { ...p, zoom: 1, fits: false, pad };
    }
  }
  return best!;
}

export function hookRect(lines: number, size: number, plate: boolean): Rect {
  const pad = plate ? 18 : 0;
  const h = Math.ceil(Math.max(1, lines) * size * HOOK.lineHeight + 2 * pad);
  return { x: SAFE.x, y: HOOK.top, w: SAFE.w, h };
}

/**
 * The note ending's box (END.noteSize, right-aligned at END.noteRight): at the bottom of the graphics stage in a
 * stack (just above the speaker's window), else just above the caption band. `chars` sizes its width estimate.
 */
export function noteRect(chars: number, stack: boolean): Rect {
  const h = Math.ceil(END.noteSize * 1.3);
  const w = Math.ceil(chars * END.noteSize * 0.55 + END.noteSize + 10);
  const y = stack ? STACK_PANEL.y + STACK_PANEL.h - 6 - h : CAPTIONS.band.top - 12 - h;
  return { x: END.noteRight - w, y, w, h };
}

export function ctaRect(size: number, withSub: boolean): Rect {
  const h = Math.ceil(size * HOOK.lineHeight + (withSub ? size * 0.62 * 1.3 : 0) + 36);
  return { x: SAFE.x, y: HOOK.top, w: SAFE.w, h };
}

type SpeakerState = { visible: boolean; win: Rect; radius: number; place: Placement };

export type FrameState = {
  layout: LayoutName;
  seg: Seg;
  speaker: SpeakerState;
  face: Rect | null;
  /** rect: the visible part of the panel this frame; full: the whole panel the graphic is laid out in. */
  panel: { rect: Rect; full: Rect; opacity: number; moment?: string } | null;
  caption: { cx: number; cy: number; minX: number; maxX: number; maxY: number };
  hook: { opacity: number } | null;
  cta: { opacity: number } | null;
  /** The note ending: its opacity and whether it sits on the stack's stage. */
  note: { opacity: number; stack: boolean } | null;
  /**
   * The stack structure's move: 0 the speaker full screen, 1 at rest in the bottom window; between, the one move.
   * null outside a stack short.
   */
  move: number | null;
  /** The graphics drawn in the panel this frame: the stretch they come from, and their opacity (the end card's fade). */
  graphics: { seg: Seg; opacity: number } | null;
  /** During a crossfade layout change: the previous layout's speaker, drawn over the new frame at opacity 1 - k. */
  fade: { speaker: SpeakerState; k: number } | null;
  /**
   * The stack's b-roll: a stack moment with `media` fills the whole top of the frame above the speaker's window,
   * edge to edge (x 0 to 1080, y 0 to the window's top: STACK.top at rest), no gap and no rounded box. It is picture,
   * not text, so the safe box does not apply to it. `shots`: the footage on screen and its opacity (the moments'
   * crossfade, LAYOUT.momentFadeSec, times the graphics' own opacity); the stage keeps running under it.
   */
  broll: { rect: Rect; shots: { moment: string; opacity: number }[] } | null;
};

export type Timing = Pick<ShortData, "durationInFrames" | "fps" | "layouts" | "framing" | "face" | "video" |
  "speaker" | "hook" | "end"> & Partial<Pick<ShortData, "change" | "moments">>;

export function segAt(layouts: Seg[], f: number): number {
  for (let i = 0; i < layouts.length; i++) if (f >= layouts[i].from && f < layouts[i].to) return i;
  return Math.max(0, layouts.length - 1);
}

function zoomAt(framing: { at: number; zoom: number }[], f: number): number {
  let z = 1;
  for (const s of framing) if (s.at <= f) z = s.zoom;
  return z;
}

/** Whether the speaker shows in a layout: full screen and in the card; hidden under a full graphic or b-roll. */
export const speakerShows = (layout: LayoutName) => layout === "speaker" || layout === "card" || layout === "stack";

/** Frames of the stack's move. */
export const moveFrames = (fps: number) => Math.max(1, Math.round(STACK.moveSec * fps));

/**
 * The stack's move on frame f: 0 full screen, 1 at rest in the bottom window. Into a stack stretch from the
 * speaker the move runs over its first moveFrames (calm ease in and out, no bounce); out of it (a reward on the
 * speaker) the reverse runs over the speaker stretch's first moveFrames. null when no stack is involved.
 */
export function moveAt(layouts: Seg[], i: number, f: number, fps: number): number | null {
  const seg = layouts[i];
  const prev = i > 0 ? layouts[i - 1] : null;
  const n = moveFrames(fps);
  if (seg.layout === "stack") {
    if (prev && prev.layout === "stack") return 1;
    return ease(clamp((f - seg.from) / n, 0, 1));
  }
  if (seg.layout === "speaker" && prev && prev.layout === "stack" && f < seg.from + n) return 1 - ease(clamp((f - seg.from) / n, 0, 1));
  return null;
}

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

function layoutPlace(t: Timing, layout: LayoutName, f: number, move: number | null = null): SpeakerState {
  const src = { w: t.video.w, h: t.video.h };
  if (move !== null) {
    // one placement carried to the other: both cover their windows, so every frame between covers its window too
    const full = speakerPlacement(src, t.face, t.speaker.zoom * zoomAt(t.framing, f), t.speaker.minFaceTop);
    const st = stackPlacement(src, t.face);
    const top = STACK.top * move;
    return {
      visible: true,
      win: { x: 0, y: top, w: CANVAS.w, h: CANVAS.h - top },
      place: { scale: lerp(full.scale, st.scale, move), x: lerp(full.x, st.x, move), y: lerp(full.y, st.y, move) },
      radius: 0,
    };
  }
  if (layout === "card") return { visible: true, win: CARD, place: cardPlacement(src, t.face), radius: 1 };
  return {
    visible: speakerShows(layout),
    win: CANVAS_RECT,
    place: speakerPlacement(src, t.face, t.speaker.zoom * zoomAt(t.framing, f), t.speaker.minFaceTop),
    radius: 0,
  };
}

/** The one caption anchor: the same in every layout and on every frame. */
export const CAPTION_ANCHOR = { cx: CANVAS.w / 2, cy: CAPTIONS.y } as const;

/** Everything's position and visibility on frame f. */
export function stateAt(t: Timing, f: number): FrameState {
  const i = segAt(t.layouts, f);
  const seg = t.layouts[i];
  const prev = i > 0 ? t.layouts[i - 1] : null;
  const src = { w: t.video.w, h: t.video.h };

  const move = moveAt(t.layouts, i, f, t.fps);
  const speaker = layoutPlace(t, seg.layout, f, move);
  const face = speaker.visible ? faceBox(speaker.place, src, t.face) : null;
  const xf = Math.max(0, Math.round(t.change?.crossfade ?? 0));
  const fade = prev && xf > 0 && f < seg.from + xf && prev.layout !== seg.layout && move === null
    ? { speaker: layoutPlace(t, prev.layout, f), k: clamp((f - seg.from + 1) / (xf + 1), 0, 1) }
    : null;

  let panel: FrameState["panel"] = null;
  if (seg.layout === "card") panel = { rect: PANEL, full: PANEL, opacity: 1, moment: seg.moment };
  else if (seg.layout === "graphic") panel = { rect: GRAPHIC, full: GRAPHIC, opacity: 1, moment: seg.moment };
  else if (seg.layout === "broll") panel = { rect: CANVAS_RECT, full: CANVAS_RECT, opacity: 1, moment: seg.moment };
  let graphics: FrameState["graphics"] = panel && seg.moment !== "end" ? { seg, opacity: 1 } : null;
  if (move !== null) {
    // the stage is uncovered as the speaker moves down (and covered as the speaker moves back): never drawn over the footage
    const h = clamp(speaker.win.y - STACK.gap - STACK_PANEL.y, 0, STACK_PANEL.h);
    const own = seg.layout === "stack" ? seg : prev!;
    panel = { rect: { ...STACK_PANEL, h }, full: STACK_PANEL, opacity: 1, moment: own.moment };
    graphics = null;
    if (own.moment !== "end") graphics = { seg: own, opacity: 1 };
    else if (prev && prev.layout === "stack" && seg.moment === "end") {
      // the thumbnail end card takes the stage: the graphics give way over STACK.endFadeSec
      const k = (f - seg.from) / Math.max(1, Math.round(STACK.endFadeSec * t.fps));
      if (k < 1) graphics = { seg: prev, opacity: 1 - ease(clamp(k, 0, 1)) };
    }
  }

  const hookFade = Math.max(1, Math.round(0.25 * t.fps));
  const hook = f >= t.hook.from && f < t.hook.to ? { opacity: clamp((t.hook.to - f) / hookFade, 0, 1) } : null;
  // a shot that opens while the hook title fades out fades in as the title goes (a crossfade, never both at once)
  const underHook = 1 - (hook?.opacity ?? 0);
  let broll: FrameState["broll"] = null;
  if (move !== null && graphics && graphics.seg.layout === "stack" && t.moments?.some((m) => m.media)) {
    const list = stretchMoments(t.moments, graphics.seg);
    const on = momentOn(list, f, Math.max(1, Math.round(LAYOUT.momentFadeSec * t.fps)));
    const shots: { moment: string; opacity: number }[] = [];
    if (on.prev?.media) shots.push({ moment: on.prev.id, opacity: (1 - on.k) * graphics.opacity * underHook });
    if (on.cur?.media) shots.push({ moment: on.cur.id, opacity: on.k * graphics.opacity * underHook });
    // only the uncovered top: never over the speaker's window, during the move too
    const h = clamp(speaker.win.y, 0, STACK.top);
    if (shots.some((x) => x.opacity > 0) && h > 0) broll = { rect: { x: 0, y: 0, w: CANVAS.w, h }, shots: shots.filter((x) => x.opacity > 0) };
  }

  const capH = CAPTIONS.size * CAPTIONS.lineHeight;
  const caption = {
    cx: CAPTION_ANCHOR.cx,
    cy: Math.min(CAPTION_ANCHOR.cy, bottom(SAFE) - capH / 2),
    minX: SAFE.x,
    maxX: right(SAFE),
    maxY: bottom(SAFE),
  };

  const cta = t.end.mode === "cta" && f >= t.end.from
    ? { opacity: clamp((f - t.end.from) / Math.max(1, Math.round(0.3 * t.fps)), 0, 1) }
    : null;
  const note = t.end.mode === "note" && f >= t.end.from
    ? { opacity: ease(clamp((f - t.end.from) / Math.max(1, Math.round(END.noteFadeSec * t.fps)), 0, 1)), stack: move === 1 }
    : null;
  return { layout: seg.layout, seg, speaker, face, panel, caption, hook, cta, fade, move, graphics, note, broll };
}

/** The word of a caption page being spoken on frame f (it stays lit until the next word starts), or -1. */
export function activeWord(words: { from: number }[], f: number): number {
  let k = -1;
  for (let i = 0; i < words.length; i++) if (words[i].from <= f) k = i;
  return k;
}

/** The caption box for a page of width w, centred on the anchor and kept inside the safe box. */
export function captionRect(s: FrameState, w: number, size: number = CAPTIONS.size): Rect {
  const h = size * CAPTIONS.lineHeight;
  const half = Math.min(w, SAFE.w) / 2;
  const cx = clamp(s.caption.cx, s.caption.minX + half, s.caption.maxX - half);
  return { x: cx - w / 2, y: s.caption.cy - h / 2, w, h };
}

/** Frames where the layout changes (each a cut or a short crossfade), for the stills sheet and the checks. */
export function layoutChanges(t: Pick<Timing, "layouts">): number[] {
  return t.layouts.slice(1).filter((s, i) => s.layout !== t.layouts[i].layout).map((s) => s.from);
}

/**
 * The layout changes that count against the change budget: between the speaker and a graphics layout (card or
 * full-screen graphic) only. A b-roll shot is a cut-away that the speaker stretch around it carries (it has its
 * own allowance, LIMITS.brollShotsMax), and the thumbnail end card is the ending, not a change.
 */
export function budgetChanges(t: Pick<Timing, "layouts">): number[] {
  const core = t.layouts.filter((s) => s.layout !== "broll" && s.moment !== "end");
  // the change lands where the layout before it ends (a b-roll shot between them is the speaker's cut-away)
  return core.slice(1).map((s, i) => (s.layout !== core[i].layout ? core[i].to : -1)).filter((f) => f >= 0);
}

/** The stack's b-roll area at rest: the whole top of the frame above the speaker's window (1080x1020). */
export const STACK_TOP: Rect = { x: 0, y: 0, w: CANVAS.w, h: STACK.top };

/**
 * How b-roll footage sits in its box (cover fit): the CSS object-position that puts the focus point (fractions
 * of the source, 0.5 0.5 the centre) as near the box's centre as the footage allows, the transform origin on that
 * point so a zoom keeps it in place, the zoom (1 to LIMITS.brollZoomMax) and the brightness (1 + lift). Without
 * the source's size the focus is used as the object-position itself. Pure: the render and the tests share it.
 */
export function mediaFit(
  m: { focus?: { x: number; y?: number } | null; zoom?: number; lift?: number; w?: number; h?: number },
  box: { w: number; h: number },
): { position: string; origin: string; zoom: number; brightness: number } {
  const fx = clamp(m.focus?.x ?? 0.5, 0, 1), fy = clamp(m.focus?.y ?? 0.5, 0, 1);
  const zoom = clamp(m.zoom ?? 1, 1, 2);
  const brightness = 1 + clamp(m.lift ?? 0, 0, 0.5);
  const pct = (v: number) => `${(v * 100).toFixed(2)}%`;
  if (!m.w || !m.h) return { position: `${pct(fx)} ${pct(fy)}`, origin: `${pct(fx)} ${pct(fy)}`, zoom, brightness };
  const s = Math.max(box.w / m.w, box.h / m.h);
  const iw = m.w * s, ih = m.h * s;
  const axis = (f: number, img: number, b: number) => {
    const off = clamp(f * img - b / 2, 0, Math.max(0, img - b));
    return { pos: img > b + 0.5 ? off / (img - b) : 0.5, origin: (f * img - off) / b };
  };
  const ax = axis(fx, iw, box.w), ay = axis(fy, ih, box.h);
  return { position: `${pct(ax.pos)} ${pct(ay.pos)}`, origin: `${pct(clamp(ax.origin, 0, 1))} ${pct(clamp(ay.origin, 0, 1))}`, zoom, brightness };
}

export const END_TAIL_SEC = END.tailSec;

/**
 * The close on picture: how far the whole frame has eased to the stage colour on frame f (0 to 1), over the last
 * `end.fade` frames, reaching the stage colour on the last frame. The last graphic and the end note simply hold
 * under it; nothing else moves. 0 everywhere when the short has no fade (a loop). Pure: the render and the tests share it.
 */
export function endFadeAt(d: { durationInFrames: number; end: { fade?: number } }, f: number): number {
  const n = Math.max(0, Math.round(d.end.fade ?? 0));
  if (n < 2) return 0;
  const start = d.durationInFrames - n;
  if (f < start) return 0;
  return ease(clamp((f - start + 1) / n, 0, 1));
}

/** The sound effects' volume under the close: they fade with the frame's ease (1 before it). */
export const endVolumeAt = (d: { durationInFrames: number; end: { fade?: number } }, f: number) => 1 - endFadeAt(d, f);

/**
 * The moments shown in each graphics stretch, and the one on screen on a frame: inside a stretch a moment
 * holds until the next one opens, so the panel is never empty between them. Pure: the runtime and the checks share it.
 */
export function stretchMoments(moments: Moment[], seg: { from: number; to: number; layout: string }): Moment[] {
  return moments.filter((m) => m.layout === seg.layout && m.from < seg.to && m.to > seg.from)
    .sort((a, b) => (a.open ?? a.from) - (b.open ?? b.from));
}

/** The moment on screen on frame f of a stretch (the last one opened), with the one before while they crossfade. */
export function momentOn(list: Moment[], f: number, fadeFrames: number): { cur: Moment | null; prev: Moment | null; k: number } {
  let i = -1;
  for (let j = 0; j < list.length; j++) if ((list[j].open ?? list[j].from) <= f) i = j;
  if (i < 0) return { cur: list[0] ?? null, prev: null, k: 1 };
  const cur = list[i];
  const since = f - (cur.open ?? cur.from);
  if (i > 0 && since < fadeFrames) return { cur, prev: list[i - 1], k: clamp((since + 1) / (fadeFrames + 1), 0, 1) };
  return { cur, prev: null, k: 1 };
}

/** True while the stack's move is under way on frame f (strictly between full screen and at rest). */
export function moving(t: Pick<ShortData, "layouts" | "fps">, f: number): boolean {
  if (!t.layouts.length) return false;
  const m = moveAt(t.layouts, segAt(t.layouts, f), f, t.fps);
  return m !== null && m > 0 && m < 1;
}

/**
 * The picture hold over the speaker on frame f (ShortData.holds), or null: its still and its opacity. A join's
 * dissolve fades the outgoing frame out over its frames (1 - k / (n + 1)), and is a hard cut (no hold) when any
 * of its frames falls in the stack's move; a hold over black frames stays opaque. Pure: tested.
 */
export function holdAt(t: Pick<ShortData, "layouts" | "fps"> & { holds?: ShortData["holds"] }, f: number): { src: string; opacity: number } | null {
  for (const h of t.holds || []) {
    if (f < h.from || f >= h.to) continue;
    if (!h.fade) return { src: h.src, opacity: 1 };
    let inMove = false;
    for (let g = h.from - 1; g <= h.to && !inMove; g++) inMove = moving(t, g);
    if (inMove) continue;
    const n = h.to - h.from;
    return { src: h.src, opacity: 1 - (f - h.from + 1) / (n + 1) };
  }
  return null;
}
