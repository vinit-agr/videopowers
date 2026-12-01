/**
 * The automatic checks. Geometry checks walk the same stateAt() the render draws from, so they test exactly
 * what will be on screen; file checks measure the rendered file with ffmpeg.
 */
import { CANVAS, CAPTIONS, END, LIMITS, PLATFORM, SAFE, STACK } from "../templates/studio/src/runtime/defaults";
import { bottom, captionRect, ctaRect, hookRect, inside, noteRect, intersects, moveFrames, right, SAFE_RECT, stackPlacement, stateAt, STACK_WIN, stretchMoments } from "../templates/studio/src/runtime/geometry";
import type { Look } from "../templates/studio/src/runtime/look";
import { phraseFrame } from "../templates/studio/src/runtime/phrase";
import type { ShortData } from "../templates/studio/src/runtime/types";
import { pageProblems } from "./captions";
import type { CutEnd, CutList } from "./cut";
import { syncShiftFrames } from "./cut";
import type { Clip } from "./finder";
import { blackSpans, endLevel, measureR128, probe, silenceSpans } from "./media";
import { numbersInSource } from "./plan";
import { spokenNumbers, unsaidNumbers } from "./words";

const CANVAS_W = 1080;

/** `note`: a line said once per run rather than per short (a limit of the source, not of the plan). */
export type Result = { name: string; pass: boolean; level: "error" | "warn"; detail: string; note?: string };

const ok = (name: string, detail = "ok"): Result => ({ name, pass: true, level: "error", detail });
const fail = (name: string, detail: string, level: "error" | "warn" = "error"): Result => ({ name, pass: false, level, detail });
const sec = (f: number, fps: number) => `${(f / fps).toFixed(2)} s`;

/** Safe box, face never covered, captions in one place inside the box, hook never under a panel. */
export function geometryChecks(d: ShortData, look: Look, step = 1): Result[] {
  const safe: string[] = [];
  const face: string[] = [];
  const clash: string[] = [];
  const empty: string[] = [];
  const seeThrough: string[] = [];
  const place: string[] = [];
  let capY: number | null = null;
  const hr = hookRect(d.hook.lines.length, look.hook.size, look.hook.plate);
  const cr = ctaRect(look.hook.size, Boolean(d.end.sub));
  const note = (list: string[], f: number, what: string) => {
    if (list.length < 6) list.push(`${sec(f, d.fps)}: ${what}`);
    else if (list.length === 6) list.push("...");
  };
  for (let f = 0; f < d.durationInFrames; f += step) {
    const s = stateAt(d, f);
    const page = d.pages.find((p) => f >= p.from && f < p.to);
    const boxes: { name: string; r: ReturnType<typeof captionRect> }[] = [];
    if (page) {
      const scale = Math.max(CAPTIONS.minScale, Math.min(1, CAPTIONS.maxWidth / Math.max(1, page.width)));
      boxes.push({ name: `caption "${page.text}"`, r: captionRect(s, Math.min(page.width * scale, CAPTIONS.maxWidth), look.captions.size * scale) });
    }
    if (capY === null) capY = s.caption.cy;
    else if (Math.abs(s.caption.cy - capY) > 0.5 || Math.abs(s.caption.cx - CANVAS_W / 2) > 0.5) note(place, f, `captions at y ${s.caption.cy.toFixed(0)} in the ${s.layout} layout, not ${capY.toFixed(0)}`);
    if (s.hook && s.hook.opacity > 0) boxes.push({ name: "hook", r: hr });
    if (s.cta && s.cta.opacity > 0) boxes.push({ name: "call to action", r: cr });
    if (s.note && s.note.opacity > 0) {
      const nr = noteRect(d.end.line.length, s.note.stack);
      boxes.push({ name: "end note", r: nr });
      if (right(nr) > PLATFORM.rightUi + 0.5 || bottom(nr) > PLATFORM.bottomUi) note(safe, f, "the end note runs under the platforms' buttons");
    }
    const staged = s.layout === "card" || s.layout === "stack" || s.move !== null;
    if (s.panel && s.panel.opacity > 0 && s.panel.rect.h > 0 && staged) boxes.push({ name: "graphic panel", r: s.panel.rect });
    for (const b of boxes) if (!inside(b.r, SAFE_RECT)) note(safe, f, `${b.name} outside the safe box`);
    if (s.face) {
      if (!inside(s.face, { x: SAFE.x - 40, y: SAFE.y - 40, w: SAFE.w + 80, h: SAFE.h + 80 })) note(safe, f, "the face leaves the safe box");
      for (const b of boxes) if (intersects(b.r, s.face)) note(face, f, `${b.name} covers the face`);
    }
    if (staged && s.panel && s.panel.opacity > 0 && s.panel.rect.h > 0 && intersects(s.panel.rect, s.speaker.win)) note(seeThrough, f, `the panel over the speaker ${s.layout === "card" ? "card" : "window"}`);
    if (s.panel && s.panel.opacity > 0 && s.panel.opacity < 1 && s.face && intersects(s.panel.rect, s.face)) note(seeThrough, f, "a see-through panel over the face");
    if (s.hook && s.hook.opacity > 0 && s.panel && s.panel.opacity > 0 && s.panel.rect.h > 0 && intersects(hr, s.panel.rect)) note(clash, f, "the hook title is up while a graphic is at the top");
    if (s.cta && s.panel && s.panel.opacity > 0 && s.layout === "card" && intersects(cr, s.panel.rect)) note(clash, f, "the call to action is up while a graphic is at the top");
    const hasGraphic = s.panel && s.panel.opacity > 0 && d.moments.some((m) => f >= (m.open ?? m.from) - d.fps && f < m.to + d.fps);
    if (!s.speaker.visible && !hasGraphic) note(empty, f, "no speaker and no graphic");
  }
  return [
    safe.length ? fail("safe box", safe.join("; ")) : ok("safe box", "captions, hook, panels and face inside x 90-990, y 260-1660"),
    face.length ? fail("face never covered", face.join("; ")) : ok("face never covered"),
    place.length ? fail("captions in one place", place.join("; ")) : ok("captions in one place", `centred at y ${capY ?? CAPTIONS.y} in every layout`),
    seeThrough.length ? fail("nothing see-through over the face", seeThrough.join("; ")) : ok("nothing see-through over the face"),
    clash.length ? fail("hook and ending clear of graphics", clash.join("; ")) : ok("hook and ending clear of graphics"),
    empty.length ? fail("no empty moments", empty.join("; ")) : ok("no empty moments (layout)"),
    ...stackChecks(d),
    d.hook.from === 0 && d.hook.to >= d.fps ? ok("hook in the first second", `on screen 0 to ${sec(d.hook.to, d.fps)}`) : fail("hook in the first second", `on screen ${sec(d.hook.from, d.fps)} to ${sec(d.hook.to, d.fps)}`),
  ];
}

/**
 * The stack structure's own checks (none for a classic short): the speaker at rest fills the bottom full width and
 * full bleed with no gap; one move into the stack and at most one back, each STACK.moveSec long; the caption band
 * on the speaker's window on every frame; the face inside the window, clear of the caption band.
 */
export function stackChecks(d: ShortData): Result[] {
  if (!d.layouts.some((l) => l.layout === "stack")) return [];
  const bleed: string[] = [], cap: string[] = [], face: string[] = [], top: string[] = [];
  const note = (list: string[], f: number, what: string) => { if (list.length < 6) list.push(`${sec(f, d.fps)}: ${what}`); };
  for (let f = 0; f < d.durationInFrames; f++) {
    const s = stateAt(d, f);
    if (s.move === null) continue;
    const w = s.speaker.win;
    if (w.x !== 0 || right(w) !== CANVAS.w || bottom(w) !== CANVAS.h) note(bleed, f, `speaker window x ${w.x}-${right(w)}, bottom ${bottom(w)}`);
    // the footage covers its window on every frame, moving or not: no gap at any edge
    const p = s.speaker.place, fw = d.video.w * p.scale, fh = d.video.h * p.scale;
    if (p.x > w.x + 0.5 || p.x + fw < right(w) - 0.5 || p.y > w.y + 0.5 || p.y + fh < bottom(w) - 0.5) note(bleed, f, "a gap between the footage and its window");
    if (s.move === 1 && Math.abs(w.y - STACK.top) > 0.5) note(bleed, f, `window top ${w.y}, not ${STACK.top}`);
    if (CAPTIONS.band.top < w.y) note(cap, f, `caption band (y ${CAPTIONS.band.top}) above the speaker's window (y ${w.y.toFixed(0)})`);
    // the same rule as stackPlacement: the top at least STACK.minFacePad below the window's top, the bottom
    // STACK.captionPad above the caption band, with its half-pixel tolerance (no fail on float noise)
    if (s.broll) {
      // the b-roll is picture: it fills the top edge to edge, down to the speaker's window, never over it
      const r = s.broll.rect;
      if (r.x !== 0 || r.y !== 0 || r.w !== CANVAS.w) note(top, f, `b-roll at x ${r.x}-${right(r)}, y ${r.y}: not the full width from the top`);
      if (Math.abs(bottom(r) - Math.min(w.y, STACK.top)) > 0.5) note(top, f, `b-roll ends at y ${bottom(r).toFixed(0)}, the speaker's window starts at ${w.y.toFixed(0)}`);
      // a crossfade (the title fading out as the shot fades in) is fine; both clearly up at once is not
      const shotUp = Math.max(0, ...s.broll.shots.map((x) => x.opacity));
      if (s.hook && s.hook.opacity * shotUp > 0.3) note(top, f, "the hook title is up over the b-roll");
    }
    if (s.move === 1 && s.face && (s.face.y < w.y + STACK.minFacePad - 0.5 || bottom(s.face) > CAPTIONS.band.top - STACK.captionPad + 0.5)) note(face, f, `face box y ${s.face.y.toFixed(0)}-${bottom(s.face).toFixed(0)} not between the window top ${w.y} and the caption band ${CAPTIONS.band.top}`);
  }
  // moves: into a stack from the speaker, and out of it to the speaker
  let into = 0, out = 0;
  d.layouts.forEach((l, i) => {
    const prev = d.layouts[i - 1];
    if (!prev) return;
    if (l.layout === "stack" && prev.layout !== "stack") into++;
    if (prev.layout === "stack" && l.layout !== "stack") out++;
  });
  const others = d.layouts.filter((l) => l.layout !== "stack" && l.layout !== "speaker").length;
  const moves = into <= 1 && out <= 1 && !others && d.layouts[0].layout !== "stack";
  const fits = stackPlacement({ w: d.video.w, h: d.video.h }, d.face).fits;
  const shots = d.moments.filter((m) => m.layout === "stack" && m.media).length;
  return [
    ...(shots ? [top.length ? fail("stack: b-roll fills the top", top.join("; ")) : ok("stack: b-roll fills the top", `${shots} shot(s): x 0-${CANVAS.w}, y 0-${STACK.top} at rest, down to the speaker's window`)] : []),
    bleed.length ? fail("stack: speaker full bleed", bleed.join("; ")) : ok("stack: speaker full bleed", `x 0-${CANVAS.w}, y ${STACK.top}-${CANVAS.h} at rest, no gap on any frame`),
    moves ? ok("stack: one move each way at most", `${into} move in${out ? `, ${out} back` : ""}, ${(moveFrames(d.fps) / d.fps).toFixed(2)} s each`)
      : fail("stack: one move each way at most", `${into} move(s) in, ${out} back${others ? `, ${others} other layout stretch(es)` : ""}${d.layouts[0].layout === "stack" ? ", no full-screen hook" : ""}`),
    cap.length ? fail("stack: captions on the speaker", cap.join("; ")) : ok("stack: captions on the speaker", `band y ${CAPTIONS.band.top}-${CAPTIONS.band.bottom} inside the speaker's window`),
    face.length || !fits ? fail("stack: face in the window", face.length ? face.join("; ") : "no zoom fits the face between the window top and the caption band: use the classic structure")
      : ok("stack: face in the window", "between the window top and the caption band"),
  ];
}

export function captionChecks(d: ShortData, look: Look, maxWords: number): Result[] {
  const probs = pageProblems(d.pages, { maxWords: Math.min(maxWords, look.captions.maxWords), maxWidth: CAPTIONS.maxWidth });
  const hard = probs.filter((p) => !p.problem.startsWith("orphan"));
  const soft = probs.filter((p) => p.problem.startsWith("orphan"));
  const covered = d.words.filter((w) => !d.pages.some((p) => w.from >= p.from && w.from < p.to));
  return [
    hard.length ? fail("captions fit", hard.slice(0, 6).map((p) => `"${p.text}": ${p.problem}`).join("; ")) : ok("captions fit", `${d.pages.length} pages, up to ${maxWords} words, one line`),
    soft.length ? fail("no orphan words", soft.slice(0, 6).map((p) => `"${p.text}"`).join("; "), "warn") : ok("no orphan words"),
    covered.length ? fail("every word captioned", `${covered.length} words with no caption, first "${covered[0].w}" at ${sec(covered[0].from, d.fps)}`) : ok("every word captioned"),
  ];
}

export function numberChecks(d: ShortData, clip: Clip, graphicsSrc: string): Result[] {
  const said = spokenNumbers(clip.words);
  const bad: string[] = [];
  const scan = (where: string, t: string) => { for (const n of unsaidNumbers(t, said)) bad.push(`${where} "${t}": ${n}`); };
  scan("hook", d.hook.text);
  if (d.end.mode !== "loop") scan(d.end.mode === "cta" ? "call to action" : "end card", `${d.end.line} ${d.end.sub}`);
  for (const m of d.moments) for (const t of m.text) scan(m.id, t);
  const listed = new Set(d.moments.flatMap((m) => m.text.flatMap((t) => unsaidNumbers(t, new Set()))));
  const code = numbersInSource(graphicsSrc).filter((x) => x.values.some((v) => !said.has(Math.round(v * 1e6) / 1e6) && !listed.has(v)));
  return [
    bad.length ? fail("every number on screen is said", bad.join("; ")) : ok("every number on screen is said"),
    code.length ? fail("graphics code numbers", `text in graphics.tsx with numbers never said: ${code.slice(0, 5).map((c) => `"${c.text}"`).join(", ")} (list shown text in the plan's "text")`, "warn") : ok("graphics code numbers"),
  ];
}

export function syncCheck(list: CutList, clip: Clip, applied: boolean): Result {
  if (!clip.sync?.length) return ok("lip sync applied", "no lip-sync shifts touch this clip");
  if (!applied) return fail("lip sync applied", "cut from the long video: its shifts apply to the clean footage only", "warn");
  const fps = list.fps;
  const wrong: string[] = [];
  for (const s of list.syncApplied) {
    const want = syncShiftFrames(s, fps, clip.fps);
    const a = Math.round(s.from * fps), b = Math.round(s.to * fps);
    for (const sp of list.spans) if (sp.a < b && sp.b > a && sp.a >= a && sp.b <= b && sp.shift !== want) wrong.push(`${sp.a}-${sp.b}: ${sp.shift} not ${want}`);
  }
  return wrong.length ? fail("lip sync applied", wrong.join("; ")) : ok("lip sync applied", `${list.syncApplied.length} stretch(es), ${list.spans.filter((s) => s.shift).length} span(s) shifted`);
}

export function placeholderCheck(d: ShortData, graphicsSrc: string, final: boolean): Result {
  const code = graphicsSrc.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  const missing = d.moments.filter((m) => !m.media && !new RegExp(`(^|[\\s{,])["']?${m.id}["']?\\s*:`, "m").test(code)).map((m) => m.id);
  if (!missing.length) return ok("every moment has its graphic");
  return fail("every moment has its graphic", `placeholders for ${missing.join(", ")}`, final ? "error" : "warn");
}

export type Measured = {
  id: string; area: number; bottom: number; top?: number; left?: number; right?: number; empty: boolean;
  cells?: number; solid?: number;
  /** Sides of the box the drawing touches (it ran into the clip: text or a shape cut off). */
  clipped?: string[];
};

/**
 * The balance check on a built graphic: not empty, not crowded (its content covers LIMITS.balanceMin to
 * balanceMax of its panel), centred, and nothing cut off at the box's edge.
 */
export function balanceResult(results: Measured[], boxShare = 1): Result {
  if (!results.length) return ok("graphics balanced", "no drawn graphics");
  const area = (r: Measured) => r.area * boxShare;
  const cx = (r: Measured) => ((r.left ?? 0) + (r.right ?? 1)) / 2;
  const cy = (r: Measured) => ((r.top ?? 0) + r.bottom) / 2;
  const why = (r: Measured): string[] => {
    if (r.empty) return ["nothing drawn"];
    const out: string[] = [];
    if (area(r) < LIMITS.balanceMin) out.push(`covers ${(area(r) * 100).toFixed(0)} % of its panel: too empty (aim for ${LIMITS.balanceMin * 100} to ${LIMITS.balanceMax * 100} %)`);
    if (area(r) > LIMITS.balanceMax) out.push(`covers ${(area(r) * 100).toFixed(0)} % of its panel: crowded (aim for ${LIMITS.balanceMin * 100} to ${LIMITS.balanceMax * 100} %, sizes from props.sizes)`);
    if (Math.abs(cx(r) - 0.5) > LIMITS.centreX) out.push(`its centre sits ${((cx(r) - 0.5) * 100).toFixed(0)} % off centre across: centre the composition`);
    if (Math.abs(cy(r) - 0.5) > LIMITS.centreY) out.push(`its centre sits ${((cy(r) - 0.5) * 100).toFixed(0)} % off centre down: centre the composition`);
    if (r.clipped?.length) out.push(`cut off at the ${r.clipped.join(" and ")} edge: text or a shape runs past the box (shorten it or size it down)`);
    return out;
  };
  const bad = results.map((r) => ({ r, w: why(r) })).filter((x) => x.w.length);
  return bad.length
    ? fail("graphics balanced", bad.map((x) => `${x.r.id}: ${x.w.join(", ")}`).join("; "))
    : ok("graphics balanced", results.map((r) => `${r.id} ${(area(r) * 100).toFixed(0)} %`).join(", "));
}

/**
 * Frames to sample for the panel-never-empty check: through every graphics stretch, about 0.5 s after each
 * moment opens (LIMITS.mainInSec), then every second until the next moment opens or the stretch ends. A moment
 * holds until the next opens, so the gaps between moments are sampled too.
 */
export function openFrames(d: Pick<ShortData, "fps" | "moments" | "layouts">): { id: string; frame: number }[] {
  const out: { id: string; frame: number }[] = [];
  for (const seg of d.layouts) {
    if ((seg.layout !== "card" && seg.layout !== "graphic" && seg.layout !== "stack") || seg.moment === "end") continue;
    // a moment with footage is not sampled, but it still ends the drawn moment before it
    const list = stretchMoments(d.moments, seg);
    list.forEach((m, k) => {
      if (m.media) return;
      const open = m.open ?? m.from;
      const end = k + 1 < list.length ? (list[k + 1].open ?? list[k + 1].from) : seg.to;
      const first = open + Math.round(LIMITS.mainInSec * d.fps);
      const last = end - 1;
      for (let f = first; f <= last; f += d.fps) out.push({ id: m.id, frame: f });
      if (first > last) out.push({ id: m.id, frame: Math.max(open, last) });
    });
  }
  return out;
}

/**
 * The font sizes a graphics file sets as literals: `fontSize: 28` or `fontSize={28}`, and a name bound to a literal
 * (`const TAG = 28; ... fontSize: TAG`). Expressions (`sizes.label`, `NUM * k`) are not evaluated.
 */
export function fontSizesInSource(src: string): { text: string; px: number }[] {
  const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  const consts = new Map<string, number>();
  for (const m of code.matchAll(/\bconst\s+([A-Za-z_$][\w$]*)\s*=\s*(\d+(?:\.\d+)?)\s*[;,\n]/g)) consts.set(m[1], Number(m[2]));
  const out: { text: string; px: number }[] = [];
  for (const m of code.matchAll(/fontSize\s*[:=]\s*\{?\s*([A-Za-z_$][\w$]*|\d+(?:\.\d+)?)\s*\}?\s*(?=[,}\s])/g)) {
    const v = /^\d/.test(m[1]) ? Number(m[1]) : consts.get(m[1]);
    if (v !== undefined) out.push({ text: m[0].trim(), px: v });
  }
  return out;
}

/**
 * Font sizes a graphics file sets below LIMITS.minTextPx (fontSizesInSource). A scale-down transform on text must
 * keep its rendered size at the minimum too (graphics.md).
 */
export function smallTextInSource(src: string, min: number = LIMITS.minTextPx): { text: string; px: number }[] {
  return fontSizesInSource(src).filter((x) => x.px < min);
}

/** Font sizes a graphics file sets above LIMITS.maxTextPx (fontSizesInSource): hero type blown up. */
export function bigTextInSource(src: string, max: number = LIMITS.maxTextPx): { text: string; px: number }[] {
  return fontSizesInSource(src).filter((x) => x.px > max);
}

/**
 * Count-ups that do not land on their word: a number shown by `countTo(`, `Math.round(<n> * ...)` or
 * `(<n> * ...).toFixed(` in graphics.tsx counts on a timing of its own, which starts on the word and so shows a
 * lower number while the speaker says the value. `countUp(value, word)` from the slot props reaches the value on
 * the word's first frame; it is the only count-up accepted.
 */
export function lateCountsInSource(src: string): string[] {
  const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  const pats = [/\bcountTo\s*\(/g, /Math\.round\(\s*\d[\d.]*\s*\*/g, /\(\s*\d[\d.]*\s*\*[^()]*(?:\([^()]*\)[^()]*)*\)\s*\.toFixed\(/g];
  const out: string[] = [];
  for (const re of pats) for (const m of code.matchAll(re)) out.push(m[0].replace(/\s+/g, " ").slice(0, 40));
  return out;
}

export function countResult(src: string, hasDrawn: boolean): Result {
  if (!hasDrawn) return ok("counts land on the word", "no drawn graphics");
  const late = lateCountsInSource(src);
  return late.length
    ? fail("counts land on the word", `count-ups timed on their own: ${late.slice(0, 4).map((x) => `"${x}"`).join(", ")}; use countUp(value, word) (and landOn(word) for the bar), which reaches the value on the word's first frame`)
    : ok("counts land on the word", "every count-up uses countUp, reaching its value on its word");
}

/**
 * The phrases graphics.tsx times on (`at("...")`, `enter("...")`, `landOn("...")`, `countUp(n, "...")`) that are
 * neither a build key of a moment nor said in the clip. The runtime gives such a phrase frame 0, so the step shows
 * from the first frame instead of on its word. Template strings with `${` are skipped. Pure: tested.
 */
export function unsaidPhrases(src: string, d: Pick<ShortData, "moments" | "words">): string[] {
  const keys = new Set(d.moments.flatMap((m) => Object.keys(m.builds || {})));
  const found = [
    ...[...src.matchAll(/\b(?:at|enter|landOn)\(\s*(["'`])((?:(?!\1).)+?)\1/g)].map((m) => m[2]),
    ...[...src.matchAll(/\bcountUp\(\s*[^,()]+,\s*(["'`])((?:(?!\1).)+?)\1/g)].map((m) => m[2]),
  ];
  const out: string[] = [];
  for (const ph of found) {
    if (ph.includes("${") || keys.has(ph) || out.includes(ph)) continue;
    if (phraseFrame(d.words, ph) < 0) out.push(ph);
  }
  return out;
}

export function phraseResult(src: string, d: Pick<ShortData, "moments" | "words">, hasDrawn: boolean): Result {
  if (!hasDrawn) return ok("graphics phrases are said", "no drawn graphics");
  const miss = unsaidPhrases(src, d);
  return miss.length
    ? fail("graphics phrases are said", `timed on phrases the clip never says (they land on the first frame): ${miss.slice(0, 5).map((x) => `"${x}"`).join(", ")}; copy them from words.md or use a build key`, "warn")
    : ok("graphics phrases are said", "every phrase the graphics time on is said or a build key");
}

/** The `style={{ ... }}` object literals of a graphics source (one level of nested braces), as text. Pure: tested. */
export function styleObjects(src: string): string[] {
  const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
  return [...code.matchAll(/style=\{\{((?:[^{}]|\{[^{}]*\})*)\}\}/g)].map((m) => m[1]);
}

/**
 * Text in a box with no room around it: a style that sets a font size and a fill or a border (a card, a chip,
 * a button) but no padding, or a literal padding under LIMITS.textPadPx. Pure: tested.
 */
export function tightTextInSource(src: string): string[] {
  const out: string[] = [];
  for (const o of styleObjects(src)) {
    if (!/\bfontSize\s*:/.test(o) || !/\b(background|backgroundColor|border|borderColor|outline)\s*:/.test(o)) continue;
    const pad = /\bpadding(?:Left|Right|Inline|Top|Bottom|Block)?\s*:\s*([^,}]+)/.exec(o);
    if (!pad) {
      out.push(o.trim().slice(0, 60));
      continue;
    }
    const lits = [...pad[1].matchAll(/(^|[\s"'`])(\d+(?:\.\d+)?)(?:px)?(?=[\s"'`,]|$)/g)].map((m) => Number(m[2]));
    if (lits.length && /^\s*["'`]?[\d.\spx]+["'`]?\s*$/.test(pad[1]) && Math.min(...lits) < LIMITS.textPadPx) out.push(o.trim().slice(0, 60));
  }
  return out;
}

export function textPadResult(src: string, hasDrawn: boolean): Result {
  if (!hasDrawn) return ok("text padding", "no drawn graphics");
  const t = tightTextInSource(src);
  return t.length
    ? fail("text padding", `text in a filled or bordered box with no real padding (it reads cut off): ${t.slice(0, 3).map((x) => `"${x}..."`).join(", ")}; give a card, chip or button at least ${LIMITS.textPadPx} px of padding (about half the font size across), and room for the longest label`, "warn")
    : ok("text padding", "every boxed text has padding");
}

/**
 * Waiting shapes too faint to see: a literal opacity (alone or as the factor of an expression, `0.15 * p`) under
 * LIMITS.minWaitOpacity on a drawn shape. A fade to 0 by an expression is not flagged. Pure: tested.
 */
export function faintInSource(src: string): string[] {
  const out: string[] = [];
  for (const o of styleObjects(src)) {
    const m = /\bopacity\s*:\s*(0?\.\d+|0)(?![\d.])\s*(\*|,|$|\})/.exec(o);
    if (m && Number(m[1]) > 0 && Number(m[1]) < LIMITS.minWaitOpacity) out.push(`opacity ${m[1]}`);
  }
  return out;
}

export function faintResult(src: string, hasDrawn: boolean): Result {
  if (!hasDrawn) return ok("waiting shapes visible", "no drawn graphics");
  const f = faintInSource(src);
  return f.length
    ? fail("waiting shapes visible", `${f.length} shape(s) drawn at ${[...new Set(f)].join(", ")}: a waiting shape is quiet, never invisible on the stage; use at least ${LIMITS.minWaitOpacity} (or the muted colour at full strength)`, "warn")
    : ok("waiting shapes visible", `no literal opacity under ${LIMITS.minWaitOpacity}`);
}

/**
 * The speaker's footage in the cut: black stretches (per-frame lumas) that no hold covers. Under JOINS.blackHoldSec
 * the cut holds the nearest clear frame over them, so any left are too long or the cut predates the holds. Pure: tested.
 */
export function speakerBlackResult(black: [number, number][], holds: { from: number; to: number; fade: boolean }[], fps: number): Result {
  const left = black.filter(([a, b]) => !holds.some((h) => !h.fade && h.from <= a && h.to >= b));
  return left.length
    ? fail("no black frames (speaker)", `the speaker's footage is black ${left.map(([a, b]) => `${sec(a, fps)}-${sec(b, fps)}`).join(", ")}: run cut again (it holds a clear frame over a stretch under 1 s); a longer one is a stage 1 change`)
    : ok("no black frames (speaker)", "the speaker's footage is clear on every frame");
}

export function textSizeResult(src: string, hasDrawn: boolean): Result {
  if (!hasDrawn) return ok("text size", "no drawn graphics");
  const small = smallTextInSource(src);
  return small.length
    ? fail("text size", `text under ${LIMITS.minTextPx} px at 1080 wide (unreadable on a phone): ${small.slice(0, 5).map((x) => `${x.text} (${x.px} px)`).join(", ")}; labels 40 px and up, from props.sizes`)
    : ok("text size", `every literal font size at least ${LIMITS.minTextPx} px`);
}

/**
 * Graphic sizes: no literal font size above LIMITS.maxTextPx (hero numbers 110 to 150 px, hero words at most 96,
 * titles like a label). A literal says what it draws, so this is an error in a stack and a warning elsewhere.
 */
export function bigTextResult(src: string, hasDrawn: boolean, stack: boolean): Result {
  if (!hasDrawn) return ok("graphic sizes", "no drawn graphics");
  const big = bigTextInSource(src);
  return big.length
    ? fail("graphic sizes", `text over ${LIMITS.maxTextPx} px: ${big.slice(0, 5).map((x) => `${x.text} (${x.px} px)`).join(", ")}; hero numbers 110 to ${LIMITS.maxTextPx} px, hero words at most 96, titles like a label (40 to 56): use the stage by spreading the composition, not by scaling one thing up`, stack ? "error" : "warn")
    : ok("graphic sizes", `every literal font size at most ${LIMITS.maxTextPx} px`);
}

/**
 * The shapes of a built graphic too big for one object (blobsOf on the graphic box): solid (at least
 * LIMITS.objectFill of its box inked), not a full-width backdrop or track (under LIMITS.objectBackdrop of the width),
 * and taller than LIMITS.objectMaxH while wider than a bar (LIMITS.objectBar), or wider than LIMITS.objectMaxW while
 * taller than a bar, each past the cap by more than LIMITS.objectTol (the caps are "about"). Pure: tested.
 */
export function oversizedBlobs<T extends { w: number; h: number; fill: number }>(list: T[]): T[] {
  return list.filter((b) => b.fill >= LIMITS.objectFill && b.w < LIMITS.objectBackdrop &&
    ((b.h > LIMITS.objectMaxH + LIMITS.objectTol && b.w > LIMITS.objectBar) || (b.w > LIMITS.objectMaxW + LIMITS.objectTol && b.h > LIMITS.objectBar + 0.05)));
}

/**
 * Object size: no single solid shape in a built graphic past about LIMITS.objectMaxW of the box's width or
 * LIMITS.objectMaxH of its height (a 260 px icon, a card or phone blown up to fill the stage). A warning: shapes that
 * touch merge into one, so a dense composition can read as one object.
 */
export function objectResult(results: { id: string; blobs: { w: number; h: number; fill: number }[] }[]): Result {
  if (!results.length) return ok("object size", "no drawn graphics");
  const pc = (v: number) => `${Math.round(v * 100)} %`;
  const bad = results.map((r) => ({ id: r.id, big: oversizedBlobs(r.blobs) })).filter((x) => x.big.length);
  return bad.length
    ? fail("object size", bad.map((x) => `${x.id}: one shape spans ${pc(x.big[0].w)} of the box's width and ${pc(x.big[0].h)} of its height`).join("; ") +
      ` (one object at most about ${pc(LIMITS.objectMaxW)} wide and ${pc(LIMITS.objectMaxH)} tall, icons 72 to 112 px: spread the composition, do not scale one thing up)`, "warn")
    : ok("object size", `no single object past ${pc(LIMITS.objectMaxW)} x ${pc(LIMITS.objectMaxH)} of the box`);
}

/**
 * The names in moments' `named` that graphics.tsx never draws with the runtime's logo helper: `<Logo name="X"`
 * (or `name={"X"}`), case and punctuation ignored. A named logo the graphics do not show is a warning. Pure: tested.
 */
export function undrawnNamed(src: string, d: Pick<ShortData, "moments">): { id: string; name: string }[] {
  const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  const key = (x: string) => x.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const drawn = new Set([...code.matchAll(/<Logo\b[^>]*?\bname\s*=\s*\{?\s*(["'`])((?:(?!\1).)+?)\1/g)].map((m) => key(m[2])));
  return d.moments.flatMap((m) => (m.named || []).filter((n) => !drawn.has(key(n.name))).map((n) => ({ id: m.id, name: n.name })));
}

export function namedResult(src: string, d: Pick<ShortData, "moments">): Result {
  if (!d.moments.some((m) => m.named?.length)) return ok("named logos drawn", "no named logos");
  const miss = undrawnNamed(src, d);
  return miss.length
    ? fail("named logos drawn", `named in the plan but never drawn: ${miss.map((x) => `${x.id} "${x.name}"`).join(", ")}; draw each with <Logo name="..." height={88} /> (the real file in its own colours), or drop it from named`, "warn")
    : ok("named logos drawn", "every named logo is drawn with <Logo>");
}

/**
 * Stage usage: each built graphic's clearly visible content (strong ink only, so faint placeholders do not count)
 * spans at least LIMITS.usageW of its panel's width and LIMITS.usageH of its height. `w`, `h` are those spans as
 * shares of the panel. An error in the stack structure (the stage is the top of the frame), a warning elsewhere.
 */
export function usageResult(results: { id: string; w: number; h: number; empty?: boolean }[], stack: boolean): Result {
  if (!results.length) return ok("stage usage", "no drawn graphics");
  const bad = results.filter((r) => r.empty || r.w < LIMITS.usageW - 1e-6 || r.h < LIMITS.usageH - 1e-6);
  const pc = (v: number) => `${Math.round(v * 100)} %`;
  return bad.length
    ? fail("stage usage", bad.map((r) => `${r.id}: content spans ${pc(r.w)} of the stage's width and ${pc(r.h)} of its height (at least ${pc(LIMITS.usageW)} and ${pc(LIMITS.usageH)}): use the whole stage, one big centred idea`).join("; "), stack ? "error" : "warn")
    : ok("stage usage", results.map((r) => `${r.id} ${pc(r.w)} x ${pc(r.h)}`).join(", "));
}

/** The panel-never-empty check from measured frames (each graphic rendered alone on the plain stage). */
export function openResult(results: (Measured & { frame: number })[], fps: number): Result {
  if (!results.length) return ok("panel never empty", "no drawn graphics");
  const nothing = (r: Measured) => r.empty || r.area < LIMITS.emptyArea;
  const sparse = (r: Measured) => r.cells !== undefined && r.cells < LIMITS.openCells;
  const thin = (r: Measured) => r.solid !== undefined && r.solid < LIMITS.openSolid;
  const bad = results.filter((r) => nothing(r) || sparse(r) || thin(r));
  const what = (r: Measured) => nothing(r) ? "shows nothing" : sparse(r) ? "is nearly empty" : "shows only labels or lines (no main element yet)";
  return bad.length
    ? fail("panel never empty", bad.slice(0, 6).map((r) => `${r.id} at ${sec(r.frame, fps)}: the panel ${what(r)}`).join("; ") +
      ` (the stage or the main element enters at frame 0 with enter(0) and is in by ${LIMITS.mainInSec} s; before its word a shape may wait quietly, clearly visible, without its label or number)`)
    : ok("panel never empty", `${results.length} frame(s) sampled, each with its main element`);
}

/** Checks on a rendered file: size, length, loudness, true peak, black frames, long silences. */
export function fileChecks(file: string, d: ShortData, target: { lufs: number; tp: number }, size: { w: number; h: number }, close?: CutEnd | null): Result[] {
  const p = probe(file);
  const out: Result[] = [];
  out.push(p.width === size.w && p.height === size.h ? ok("size", `${p.width}x${p.height}`) : fail("size", `${p.width}x${p.height}, expected ${size.w}x${size.h}`));
  const want = d.durationInFrames / d.fps;
  out.push(Math.abs(p.duration - want) < 0.15 ? ok("length", `${p.duration.toFixed(2)} s`) : fail("length", `${p.duration.toFixed(2)} s, expected ${want.toFixed(2)} s`));
  const r = measureR128(file);
  out.push(Math.abs(r.lufs - target.lufs) <= 1 ? ok("loudness", `${r.lufs.toFixed(1)} LUFS`) : fail("loudness", `${r.lufs.toFixed(1)} LUFS, target ${target.lufs}`));
  out.push(r.truePeak <= target.tp + 0.05 ? ok("true peak", `${r.truePeak.toFixed(1)} dBTP`) : fail("true peak", `${r.truePeak.toFixed(1)} dBTP, ceiling ${target.tp}`));
  // the close's own ease to the stage colour (a dark stage reads as black) is not a black stretch
  const fadeFrom = (d.durationInFrames - (d.end.fade ?? 0)) / d.fps - 0.1;
  const black = blackSpans(file).filter((b) => !((d.end.fade ?? 0) > 0 && b.from >= fadeFrom));
  out.push(black.length ? fail("no black frames", black.map((b) => `${b.from.toFixed(2)}-${b.to.toFixed(2)} s`).join(", ")) : ok("no black frames"));
  // the quiet tail that runs to the end is the close (checked by "ending settles")
  const quiet = silenceSpans(file, 1.0).filter((s) => s.to - s.from >= 1.0 && s.from < p.duration - 0.5 && s.to < p.duration - 0.1);
  out.push(quiet.length ? fail("no long silences", quiet.map((q) => `${q.from.toFixed(2)}-${Math.min(q.to, p.duration).toFixed(2)} s`).join(", "), "warn") : ok("no long silences"));
  out.push(...endingResults(d, close ?? null, endLevel(file)));
  return out;
}

/**
 * "ending settles": the sound fades to near silence at the very end (its last 50 ms at most -45 dBFS, or 25 dB
 * under the short's level), the last word ends at least END.settleSec before the end (a warning naming why when
 * the source had no more room), and no caption page hangs into the frame's fade. Pure: tested.
 */
export function endingResults(d: Pick<ShortData, "fps" | "durationInFrames" | "end" | "pages" | "words">, close: CutEnd | null,
  sound: { end: number; body: number } | null): Result[] {
  const name = "ending settles";
  const out: Result[] = [];
  const fps = d.fps;
  if (!sound) out.push(fail(name, "could not read the sound at the end", "warn"));
  else if (sound.end > -45 && sound.end > sound.body - 25) {
    out.push(close ? fail(name, `the sound does not fade out: its last 50 ms are at ${sound.end.toFixed(0)} dBFS (the short ${sound.body.toFixed(0)} dBFS): ${close.frames / fps < 0.25 ? `the tail after the last word is only ${(close.frames / fps).toFixed(2)} s, too short for the fade` : "end.sound_fade_s is 0?"}`, "warn")
      : fail(name, `the sound does not fade out: its last 50 ms are at ${sound.end.toFixed(0)} dBFS (the short ${sound.body.toFixed(0)} dBFS): the cut has no close yet, run cut again (then joins, apply, draft)`));
  }
  const wordEnd = close ? close.word : d.words.length ? d.words[d.words.length - 1].to : d.durationInFrames;
  const tail = (d.durationInFrames - wordEnd) / fps;
  if (tail < END.settleSec - 0.5 / fps) {
    const why = !close ? "the cut has no tail yet: run cut again (then joins, apply, draft)"
      : close.by === "next sound" || close.by === "next word" ? `the source has no more room: the next ${close.by === "next sound" ? "sound" : "word"} in the long video starts${close.next !== null ? ` at ${close.next.toFixed(2)} s` : ""}, and the tail stops ${END.tailGuardSec} s before it`
      : close.by === "source end" ? "the source footage ends there"
      : close.by === "finder" ? "no words file and no readable sound after the last word, so the finder's cut-out stands"
      : `end.tail_s asks for only ${(close.wanted / fps).toFixed(2)} s`;
    // a limit of the source, not of the plan: nothing to fix, so it is said once per run, not as a warning per short
    if (close && (close.by === "next sound" || close.by === "next word" || close.by === "source end")) {
      out.push({ ...ok(name, `${tail.toFixed(2)} s after the last word (the source's limit: ${why})`), note: `${tail.toFixed(2)} s` });
    } else out.push(fail(name, `the last word ends ${tail.toFixed(2)} s before the end (aim for at least ${END.settleSec} s): ${why}`, "warn"));
  }
  const fade = d.end.fade ?? 0;
  const late = d.pages.filter((pg) => pg.to > d.durationInFrames - fade && pg.to > (pg.words[pg.words.length - 1]?.to ?? pg.to));
  if (late.length) out.push(fail(name, `caption "${late[0].text}" is still up in the closing fade (until ${sec(late[0].to, fps)}): apply again`));
  if (!out.some((r) => r.name === name)) out.push(ok(name, `${tail.toFixed(2)} s after the last word${sound ? `, the sound fades to ${sound.end.toFixed(0)} dBFS` : ""}${fade ? `, the frame eases out over ${sec(fade, fps)}` : ""}`));
  return out;
}

export function summary(results: Result[]): { pass: boolean; errors: number; warnings: number } {
  const errors = results.filter((r) => !r.pass && r.level === "error").length;
  const warnings = results.filter((r) => !r.pass && r.level === "warn").length;
  return { pass: errors === 0, errors, warnings };
}
