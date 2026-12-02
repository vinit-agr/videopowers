/**
 * The plan of one short (MK/<id>/plan.json, written by the main session from the kit's proposal) and what the
 * kit derives from it: word anchors, the layout timeline, framing steps for pace, caption pages, the hook and
 * the ending, then data.json for the studio. lint() holds every rule a plan can break before anything renders.
 */
import fs from "node:fs";
import path from "node:path";
import { CAPTIONS, END, HOOK, LAYOUT, LIMITS, PACE, SAFE, SOUND, STACK } from "../templates/studio/src/runtime/defaults";
import { bottom, budgetChanges, hookRect, speakerZoomFor, stackPlacement } from "../templates/studio/src/runtime/geometry";
import type { Look } from "../templates/studio/src/runtime/look";
import { wrapLines } from "../templates/studio/src/runtime/metrics";
import { speechRegions } from "../templates/studio/src/runtime/sound";
import type { Moment, Seg, ShortData } from "../templates/studio/src/runtime/types";
import { Highlight, pageProblems, paginate, titleLines, units } from "./captions";
import type { CutList, OutWord } from "./cut";
import type { Clip } from "./finder";
import { hookClearFrame, PlanMusic, PlanSfx, sfxEvents, sfxProblems } from "./sound";
import type { Settings } from "./workspace";
import { endMode, EndMode } from "./workspace";
import { FUNCTION_WORDS, fixToken, isCostOrLoss, isNumberToken, isUnit, joinSplitWords, norm, numbersIn, SENTENCE_END, spokenNumbers, unsaidNumbers } from "./words";

/**
 * B-roll footage: a library file (or a generated clip saved into MK/assets) from `start_s`, with its credit.
 * `generated` records a clip made through the workspace's video service: the service, the prompt and who approved the cost.
 * Framing in the 9:16 crop: `focus` is the point of the source to keep in frame (fractions, x 0 left to 1 right,
 * y 0 top to 1 bottom; the centre by default), `zoom` (1 to LIMITS.brollZoomMax) zooms in on it, and `lift`
 * (0 to LIMITS.brollLiftMax) gently brightens a very dark clip.
 */
export type PlanMedia = {
  file: string;
  start_s?: number;
  focus?: { x: number; y?: number } | null;
  zoom?: number;
  lift?: number;
  credit: string;
  generated?: { service: string; prompt: string; approved_by: string } | null;
};

export type PlanMoment = {
  id: string;
  /**
   * card: the split layout. graphic: a full-screen drawn graphic. broll: full-screen footage (needs `media`).
   * In the stack structure every moment is drawn on the stage ("stack"; "card" is read as "stack").
   */
  layout: "card" | "graphic" | "broll" | "stack";
  from: string;
  from_n?: number;
  to: string;
  builds?: string[];
  text?: string[];
  /** Shown texts drawn in a highlight colour: [{words, tone, good_because?}], `words` one of `text`. */
  tones?: Highlight[];
  idea: string;
  named?: { name: string; file: string; source: string }[];
  media?: PlanMedia | null;
};

export type Plan = {
  id: string;
  hash: string;
  hook: { text: string; accent: string };
  /**
   * loop: back to the first framing, nothing added. thumbnail: an end card with the long video's thumbnail
   * and one line over the speaker in the card. cta: one line (and a second) in the top zone.
   */
  end: { mode: EndMode; line?: string; sub?: string };
  highlights: Highlight[];
  moments: PlanMoment[];
  /** Sound effects: soft, few, on a spoken phrase (`at`) or a structure event (`on`); kit/sound.ts, references/sound.md. */
  sfx: PlanSfx[];
  /** The short's one music track (kit/sound.ts, references/sound.md): `mk music` lists the candidates in the rule order. */
  music?: PlanMusic | null;
  framing: "auto" | "none";
  /**
   * Phrases where a framing step must land (a hard cut to the closer framing and back, alternating), on top of
   * the automatic ones: for a pace gap the kit cannot fill on its own. Each must fall in a full-screen speaker stretch.
   */
  framing_at?: string[];
  /**
   * classic (default): the speaker, one split stretch of clean cuts, the speaker. stack: hook, retain, reward: the
   * speaker full screen for the hook, one smooth move into the bottom (full width, full bleed), the graphics on the
   * stage above for the retain (layouts.md, The stack structure).
   */
  structure?: "classic" | "stack";
  /** Stack only. graphics (default): the takeaway lands on the stage, the speaker stays in the bottom to the end. speaker: one move back to full screen for the payoff. */
  reward?: "graphics" | "speaker";
  /** The graphics' motion: calm (default) or playful (soft springs, staggers, small idle motion; graphics.md). */
  motion?: "calm" | "playful";
  notes?: string;
};

// ---------------------------------------------------------------- anchors

const toks = (s: string) => s.split(/\s+/).map(norm).filter(Boolean);

/** Index of the n-th occurrence (1-based) of `phrase` in the words at or after word index `after`; -1 if absent. */
export function findPhrase(words: { w: string }[], phrase: string, after = 0, n = 1): number {
  const want = toks(phrase.replace(/\.\.\./g, " "));
  if (!want.length) return -1;
  const have = words.map((w) => norm(w.w));
  let seen = 0;
  for (let i = after; i + want.length <= have.length; i++) {
    if (want.every((t, k) => have[i + k] === t)) {
      seen++;
      if (seen === n) return i;
    }
  }
  return -1;
}

/** Where the payoff words are said (frames, every time each phrase is said), for the sound effects' rule. Pure: tested. */
export function payoffSpans(words: { w: string; from: number; to: number }[], phrases: string[]): [number, number][] {
  const out: [number, number][] = [];
  for (const ph of phrases) {
    const n = toks(ph).length;
    if (!n) continue;
    for (let k = 1, i = findPhrase(words, ph, 0, 1); i >= 0; k++, i = findPhrase(words, ph, 0, k)) out.push([words[i].from, words[i + n - 1].to]);
  }
  return out;
}

// ---------------------------------------------------------------- proposal

/** The hook's accent lights at most this share of the title (a word or two, never the whole line). */
export const HOOK_ACCENT_SHARE = 0.6;

/**
 * Names in a hook title the clip never says: capitalised words past the first (and acronyms) that are neither
 * said nor audience words. Plain words are the title's own. Pure: tested.
 */
export function unsaidNames(title: string, said: Set<string>, audience: Set<string> = new Set()): string[] {
  const raw = title.split(/\s+/).filter(Boolean);
  const out: string[] = [];
  raw.forEach((w, i) => {
    const t = norm(w);
    const core = w.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9]+$/g, "");
    if (!core || said.has(t) || audience.has(t) || FUNCTION_WORDS.has(t)) return;
    const acronym = /^[A-Z]{2,}s?$/.test(core);
    const named = i > 0 && /^[A-Z][a-z]/.test(core) && !/[:.!?]$/.test(raw[i - 1]);
    if (acronym || named) out.push(core);
  });
  return out;
}

/** Index of the last word of the sentence holding word i. */
function sentenceEnd(words: { w: string }[], i: number): number {
  let k = i;
  while (k + 1 < words.length && !SENTENCE_END.test(words[k].w)) k++;
  return k;
}

/** Index of the first word of the sentence holding word i. */
function sentenceStart(words: { w: string }[], i: number): number {
  let k = i;
  while (k > 0 && !SENTENCE_END.test(words[k - 1].w)) k--;
  return k;
}

/** Bad news without a money or loss word: a word that says something did not happen or went wrong. */
const NEGATIVE = new Set([
  "no", "not", "none", "nothing", "nobody", "never", "cannot", "can't", "cant", "don't", "dont", "doesn't", "doesnt",
  "didn't", "didnt", "won't", "wont", "isn't", "isnt", "aren't", "arent", "wasn't", "wasnt", "without", "voicemail",
  "wrong", "problem", "problems", "worse", "worst", "lose", "lost", "gone", "blocked", "ignore", "ignored",
  "nobody's", "hang", "hangs", "unanswered",
]);

/**
 * Words that are bad news only in a bad-news phrase, never on their own: "full for weeks", "only about 38%",
 * "busy for hours" are; "pick up when your team is busy" (the fix) is not. They count when a number or a unit
 * (a count, a length of time) follows within three words.
 */
const WEAK_NEGATIVE = new Set(["busy", "full", "hard", "only", "just", "stuck", "closed", "left", "few", "little", "barely"]);

/**
 * Bad news: a cost or loss word, a word that says something did not happen or went wrong ("not", "never",
 * "voicemail"), or a weak word in a bad-news phrase (a low count or a long wait: "only 2 in 10", "full for weeks").
 */
export function badNews(text: string): boolean {
  if (isCostOrLoss(text)) return true;
  const t = text.split(/\s+/).map(norm).filter(Boolean);
  if (t.some((x) => NEGATIVE.has(x))) return true;
  return t.some((x, i) => WEAK_NEGATIVE.has(x) && t.slice(i + 1, i + 4).some((y) => isNumberToken(y) || isUnit(y)));
}

/**
 * The tone a proposal gives a phrase, a guess the main session checks: good only for a payoff said in a sentence
 * with no bad news in it and no negation right before it ("not set up to win" is never good). A graphic's label
 * (`label`) takes the loss colour (when the look has one) only when the label itself is bad news ("only 2 in 10
 * dishes") or is negated where it is said, never for another word of its sentence; a caption key word stays plain.
 */
export function proposeTone(phrase: string, sentence: string, payoff: boolean, hasBad: boolean, label = false, negated = false): Highlight["tone"] {
  if (isCostOrLoss(phrase)) return hasBad ? "bad" : "plain";
  if (negated) return label && hasBad ? "bad" : "plain";
  if (!payoff) return label && hasBad && badNews(lead(phrase, sentence)) ? "bad" : "plain";
  return badNews(sentence) ? "plain" : "good";
}

/** A phrase with the two words said right before it in its sentence ("only 2 in 10 dishes"), or the phrase alone. */
function lead(phrase: string, sentence: string): string {
  const ws = sentence.split(/\s+/).filter(Boolean).map((w) => ({ w }));
  const i = findPhrase(ws, phrase, 0);
  return i < 0 ? phrase : [...ws.slice(Math.max(0, i - 2), i).map((x) => x.w), phrase].join(" ");
}

/** Whether a negation ("not", "never", "no", "don't", ...) comes within three words before `phrase` where it is said. Pure: tested. */
export function negatedBefore(words: { w: string }[], phrase: string, after = 0): boolean {
  const i = findPhrase(words, phrase, after);
  if (i < 0) return false;
  return words.slice(Math.max(0, i - 3), i).some((w) => NEGATIVE.has(norm(w.w)) || /n't$/.test(norm(w.w)));
}

/**
 * Why a phrase may not take the good colour, or null. An error when the phrase itself is bad news (a cost,
 * "only about 38%"), a warning when only its sentence is. `good_because` lets a reasoned exception through.
 */
export function goodColourProblem(h: Highlight, sentence: string): { level: "error" | "warn"; why: string } | null {
  if (h.tone !== "good" || h.good_because) return null;
  if (isCostOrLoss(h.words)) return { level: "error", why: "is a cost or loss" };
  if (badNews(h.words)) return { level: "error", why: "is bad news" };
  if (badNews(sentence)) return { level: "warn", why: `is said as bad news ("${sentence}")` };
  return null;
}

/**
 * The sentence(s) holding a phrase said at or after word `after`. When it is not said word for word (a shown
 * label such as "Working well"), the one sentence between `after` and `end` that says most of its words (the
 * first on a tie, the first when none does): never the whole range, whose next sentence may hold an unrelated
 * "not". Exported for the tests.
 */
export function sentenceAround(words: { w: string }[], phrase: string, after: number, end = words.length - 1): string {
  const i = findPhrase(words, phrase, after);
  if (i >= 0 && i <= end) return words.slice(sentenceStart(words, i), sentenceEnd(words, i + toks(phrase).length - 1) + 1).map((w) => w.w).join(" ");
  const want = [...new Set(toks(phrase).filter((x) => !FUNCTION_WORDS.has(x)))];
  let best: [number, number] | null = null;
  let score = -1;
  for (let k = Math.max(0, after); k <= Math.min(end, words.length - 1);) {
    const k1 = Math.min(end, sentenceEnd(words, k));
    const said = new Set(words.slice(k, k1 + 1).map((w) => norm(w.w)));
    const n = want.filter((x) => said.has(x)).length;
    if (n > score) {
      score = n;
      best = [k, k1];
    }
    k = k1 + 1;
  }
  return best ? words.slice(best[0], best[1] + 1).map((w) => w.w).join(" ") : "";
}

/** Shown texts for a stretch of words: every number with its unit ("2.3%", "5 minutes", "1 in 5 people"). */
export function numberTexts(ws: { w: string }[]): string[] {
  const fake = ws.map((w, i) => ({ w: w.w, s: i, e: i + 0.5, from: i, to: i + 1 }));
  const out: string[] = [];
  for (const u of units(fake)) {
    if (!u.some((x) => isNumberToken(x.w))) continue;
    const t = u.map((x) => x.w).join(" ").replace(/[.,;:!?]+$/, "");
    if (numbersIn(t).length && !out.includes(t)) out.push(t);
  }
  return out;
}

/**
 * A first plan from the clip's brief. The main session edits it: it is a starting point, never the plan.
 * Highlights start plain unless they are payoff words said as good news; each moment runs from its first
 * phrase to the end of the sentence holding its last phrase (and on to the next sentence end until it lasts
 * about 3 s), and lists the numbers said in it as its `text`.
 */
export function propose(clip: Clip, s: Settings, look: Look, endWanted?: { mode: EndMode } | null): Plan {
  const b = clip.brief || {};
  const payoff = b.payoff_words || [];
  const key = look.policy === "payoff" ? [] : (b.key_words || []).slice(0, 4);
  const cw = clip.words || [];
  const sentenceOf = (phrase: string) => {
    const i = findPhrase(cw, phrase, 0);
    if (i < 0) return phrase;
    return cw.slice(sentenceStart(cw, i), sentenceEnd(cw, i) + 1).map((w) => w.w).join(" ");
  };
  const highlights: Highlight[] = [];
  // karaoke captions (the default) colour only the word being spoken: no keyword highlights to propose
  const keywords = look.captions.mode === "keywords";
  for (const p of keywords ? payoff : []) highlights.push({ words: p, tone: proposeTone(p, sentenceOf(p), true, Boolean(look.bad), false, negatedBefore(cw, p)) });
  for (const k of keywords ? key : []) {
    if (highlights.some((h) => norm(h.words) === norm(k))) continue;
    highlights.push({ words: k, tone: proposeTone(k, sentenceOf(k), false, Boolean(look.bad), false, negatedBefore(cw, k)) });
  }

  // every brief moment found in the words, in order; then the run of them that fits one graphics stretch
  type Cand = { m: PlanMoment; i0: number; i1: number; t0: number; t1: number; words: string };
  const found: Cand[] = [], missing: PlanMoment[] = [];
  let after = 0;
  for (const gm of b.graphic_moments || []) {
    const parts = String(gm.words || "").split(/\.\.\.|…/).map((x) => x.trim()).filter(Boolean);
    if (!parts.length) continue;
    const first = toks(parts[0]).slice(0, 5).join(" ");
    const i0 = findPhrase(cw, first, after);
    const builds = parts.length > 1 ? parts.slice(1).map((p) => toks(p).slice(0, 3).join(" ")) : [];
    const m: PlanMoment = { id: "", layout: "card", from: first, to: toks(parts[parts.length - 1]).slice(-3).join(" "), builds, text: [], tones: [], idea: gm.idea || "", named: [], media: null };
    if (i0 < 0) {
      missing.push(m);
      continue;
    }
    const lastStart = findPhrase(cw, parts[parts.length - 1], i0);
    let i1 = sentenceEnd(cw, lastStart >= 0 ? lastStart + toks(parts[parts.length - 1]).length - 1 : i0);
    const t0 = cw[i0].clip_s ?? cw[i0].s;
    while (i1 + 1 < cw.length && (cw[i1].clip_e ?? cw[i1].e) - t0 + 0.5 < LIMITS.momentMinSec) i1 = sentenceEnd(cw, i1 + 1);
    m.to = cw.slice(Math.max(i0, i1 - 2), i1 + 1).map((w) => w.w).join(" ").replace(/[.,;:!?]+$/, "");
    m.text = numberTexts(cw.slice(i0, i1 + 1));
    const isPayoff = (t: string) => payoff.some((p) => norm(p) === norm(t) || toks(t).join(" ").includes(toks(p).join(" ")));
    m.tones = m.text.map((t) => ({ words: t, tone: proposeTone(t, sentenceAround(cw, t, i0, i1), isPayoff(t), Boolean(look.bad), true, negatedBefore(cw, t, i0)) }));
    found.push({ m, i0, i1, t0, t1: cw[i1].clip_e ?? cw[i1].e, words: String(gm.words || "") });
    after = i1 + 1;
  }
  // the workspace may ask for the stack structure (maker.structure): every brief moment on the one stage, in order
  const stack = s.maker?.structure === "stack";
  const run = stack ? found.slice(0, LIMITS.stackMomentsMax) : groupMoments(found);
  if (stack) for (const c of run) c.m.layout = "stack";
  const moments: PlanMoment[] = [];
  run.forEach((c, k) => {
    const next = run[k + 1];
    // back to back: each moment holds until the next one's first word, so the stretch never breaks
    if (next && next.i0 - 1 > c.i1) {
      c.m.to = cw.slice(Math.max(c.i1 + 1, next.i0 - 3), next.i0).map((w) => w.w).join(" ").replace(/[.,;:!?]+$/, "");
    }
    moments.push({ ...c.m, id: `g${k + 1}` });
  });
  if (!found.length) for (const m of missing.slice(0, LIMITS.momentsMax)) moments.push({ ...m, id: `g${moments.length + 1}`, layout: stack ? "stack" : m.layout });
  const left = found.filter((c) => !run.includes(c));
  const notes = left.length
    ? `Left out of the one graphics stretch (in-out-in-out reads as jumps): ${left.map((c) => `"${c.words}" at ${c.t0.toFixed(1)} s`).join("; ")}. ` +
      `Each could be a b-roll shot, a framing step, or past ${LIMITS.longShortSec} s a second graphics stretch.`
    : undefined;
  const hookText = clip.hook_title || "";
  // the accent lights a short good part of the title, never the whole of it, and never a negated or bad phrase
  const accent = [...payoff, ...(b.key_words || []).filter((w) => !numbersIn(w).length)]
    .find((w) => hookText.toLowerCase().includes(w.toLowerCase()) && !isCostOrLoss(w) && !badNews(w) && w.length <= HOOK_ACCENT_SHARE * hookText.length &&
      !negatedBefore(hookText.split(/\s+/).map((x) => ({ w: x })), w)) || "";
  const mode = endWanted?.mode ?? endMode(s);
  return {
    id: clip.id,
    hash: clip.hash,
    hook: { text: hookText, accent },
    end: mode === "cta" ? { mode, line: s.end.line, sub: s.end.sub }
      : mode === "thumbnail" ? { mode, line: s.end.line || END.thumbnailLine, sub: s.end.sub }
      : mode === "note" ? { mode, line: s.end.note || END.noteLine } : { mode },
    highlights,
    moments,
    sfx: [],
    framing: "auto",
    ...(stack ? { structure: "stack" as const, reward: s.maker.reward === "speaker" ? "speaker" as const : "graphics" as const } : {}),
    ...(s.maker?.motion === "playful" ? { motion: "playful" as const } : {}),
    ...(notes ? { notes } : {}),
  };
}

/**
 * What a kept plan gets wrong after a stage 1 change (the clip's hash moved): every anchor (a moment's from, to,
 * builds, framing_at) no longer said word for word, and the first moment when it no longer opens on the same
 * phrase the new proposal would (a setup line added in front moves it). Empty when the plan still fits. Pure: tested.
 */
export function stalePlan(plan: Plan, words: { w: string }[], proposal: Plan): string[] {
  const out: string[] = [];
  const gone = (p: string | undefined) => Boolean(p && findPhrase(words, p, 0) < 0);
  for (const m of plan.moments) {
    for (const [k, v] of [["from", m.from], ["to", m.to], ...(m.builds || []).map((b) => ["build", b])] as [string, string][]) {
      if (gone(v)) out.push(`${m.id}.${k} "${v}" is no longer said`);
    }
  }
  for (const f of plan.framing_at || []) if (gone(f)) out.push(`framing_at "${f}" is no longer said`);
  const a = plan.moments[0], b = proposal.moments[0];
  if (a && b && norm(a.from) !== norm(b.from)) {
    const ia = findPhrase(words, a.from, 0), ib = findPhrase(words, b.from, 0);
    if (ia < 0 || ib < 0 || ia !== ib) out.push(`the first moment opens on "${a.from}"; the new words' proposal opens it on "${b.from}" (re-anchor it so the move lands after the hook line)`);
  }
  return out;
}

/**
 * The brief's moments that go into the proposal's one graphics stretch: the run of consecutive moments (at most
 * LIMITS.momentsMax) that spans at most LIMITS.cardMaxSec with the most moments in it, the earliest on a tie.
 * Pure on times: tested.
 */
export function groupMoments<T extends { t0: number; t1: number }>(cands: T[]): T[] {
  let best: T[] = [];
  for (let k = 0; k < cands.length; k++) {
    let j = k;
    while (j + 1 < cands.length && j + 1 - k < LIMITS.momentsMax && cands[j + 1].t1 - cands[k].t0 <= LIMITS.cardMaxSec) j++;
    if (j - k + 1 > best.length) best = cands.slice(k, j + 1);
  }
  return best;
}

// ---------------------------------------------------------------- derive

/**
 * What a problem is about. `apply --accept <kind>` lets a named kind of error through (only the kinds in
 * ACCEPTABLE); every other check still runs and stops the short.
 */
export type ProblemKind = "hook" | "moments" | "numbers" | "anchors" | "named" | "media" | "captions" | "highlights" | "ending" | "sound" | "pace";
export const ACCEPTABLE: ProblemKind[] = ["captions", "hook"];
export type Problem = { level: "error" | "warn"; what: string; kind: ProblemKind };

export type Derived = { data: ShortData; problems: Problem[] };

export type DeriveInput = {
  clip: Clip;
  plan: Plan;
  cut: CutList;
  words: OutWord[];
  video: { src: string; w: number; h: number };
  look: Look;
  settings: Settings;
  /** public path of a library file: copies happen outside; this only maps names. */
  publicPath: (file: string) => string;
  /** The studio path of a softened copy of a sound effect (SOUND.sfxSoften). Missing: publicPath. */
  sfxPath?: (file: string) => string;
  /**
   * Public path of a named real logo or screenshot (`apply` copies it to public/shorts/<id>/named/<file name>), so the
   * graphics can draw it (<Logo name=.../>). Missing: publicPath.
   */
  namedPath?: (file: string) => string;
  fileExists: (file: string) => boolean;
  /** Public path of the long video's thumbnail for a thumbnail ending, or null when none was found. */
  thumbnail?: string | null;
  /** The ending the workspace asks for (settings, else the shorts notes), to warn when a plan differs. */
  endWanted?: { mode: EndMode; from: string } | null;
  /** The source footage for the final's picture (one encode from source), or null to render from the cut. */
  source?: { src: string; start: number; w: number; h: number } | null;
  /** The cut's picture holds (a join's dissolve, a clear frame over black), drawn by the runtime over the speaker. */
  holds?: ShortData["holds"];
  /** A media file's size and length (seconds), or null when it cannot be read: for the b-roll framing and its length checks. */
  mediaInfo?: (file: string) => { w: number; h: number; duration: number } | null;
  /**
   * A sound file's loudness (a stretch of it from `from` for `dur` seconds): integrated LUFS and the loudest
   * momentary value, or null when it cannot be measured (then a file is taken as level with the speech).
   */
  audioLevel?: (file: string, from?: number, dur?: number) => { integrated: number; momentaryMax: number; truePeak?: number } | null;
};

function sentenceStarts(words: OutWord[]): number[] {
  const out: number[] = [];
  words.forEach((w, i) => {
    if (i === 0 || SENTENCE_END.test(words[i - 1].w) || w.s - words[i - 1].e > 0.35) out.push(w.from);
  });
  return out;
}

/**
 * Layout segments from the moments, gaps filled with the full-screen speaker. Every layout change is a cut that
 * lands LAYOUT.leadSec before the moment's first word. Card moments closer than LIMITS.joinGapSec share one
 * graphics stretch: the speaker card stays put while the graphics change, instead of in-out-in-out.
 */
export function layoutTimeline(moments: Moment[], duration: number, fps: number): Seg[] {
  const lead = Math.round(LAYOUT.leadSec * fps);
  const join = Math.round(LIMITS.joinGapSec * fps);
  const segs: Seg[] = [];
  const sorted = [...moments].sort((a, b) => a.from - b.from);
  let cursor = 0;
  for (const m of sorted) {
    const last = segs[segs.length - 1];
    let from = Math.max(0, m.from - lead);
    if (last && last.layout === "card" && m.layout === "card" && from - last.to < join) {
      last.to = Math.max(last.to, Math.min(duration, m.to));
      cursor = last.to;
      continue;
    }
    from = Math.max(from, cursor);
    if (from > cursor) segs.push({ layout: "speaker", from: cursor, to: from });
    segs.push({ layout: m.layout, from, to: Math.max(from + 1, Math.min(duration, m.to)), moment: m.id });
    cursor = segs[segs.length - 1].to;
  }
  if (cursor < duration) segs.push({ layout: "speaker", from: cursor, to: duration });
  // a speaker stretch under a second between two other layouts would flicker: the layout before holds over it
  for (let i = 1; i + 1 < segs.length; i++) {
    if (segs[i].layout === "speaker" && segs[i].to - segs[i].from < fps && segs[i - 1].layout === "card" && segs[i + 1].layout === "card") {
      segs[i - 1].to = segs[i + 1].to;
      segs.splice(i, 2);
      i--;
    }
  }
  return segs;
}

/**
 * The stack structure's timeline: the speaker full screen until the stack opens (LAYOUT.leadSec before the first
 * moment's first word, where the one move starts), then one stack stretch holding every moment back to back; with
 * a reward on the speaker it ends with the last moment and the speaker moves back for the rest, else it runs to
 * the end. Pure: tested.
 */
export function stackTimeline(moments: Moment[], duration: number, fps: number, reward: "graphics" | "speaker"): Seg[] {
  const sorted = [...moments].sort((a, b) => a.from - b.from);
  if (!sorted.length) return [{ layout: "speaker", from: 0, to: duration }];
  const open = Math.max(0, sorted[0].from - Math.round(LAYOUT.leadSec * fps));
  const end = reward === "speaker" ? Math.min(duration, Math.max(...sorted.map((m) => m.to))) : duration;
  const segs: Seg[] = [];
  if (open > 0) segs.push({ layout: "speaker", from: 0, to: open });
  segs.push({ layout: "stack", from: open, to: Math.max(open + 1, end), moment: sorted[0].id });
  if (end < duration) segs.push({ layout: "speaker", from: end, to: duration });
  return segs;
}

/**
 * Each moment's first frame on screen (`open`): the layout change for the first moment of a stretch; for a later
 * moment in the same graphics stretch, LAYOUT.leadSec before its first word, where it crossfades in over the one
 * before (which holds until then, so the panel is never empty).
 */
export function momentOpens(moments: Moment[], segs: Seg[], fps: number): void {
  const lead = Math.round(LAYOUT.leadSec * fps);
  for (const sg of segs) {
    if (sg.layout === "speaker") continue;
    const inside = moments.filter((m) => m.layout === sg.layout && m.from >= sg.from && m.from < sg.to).sort((a, b) => a.from - b.from);
    inside.forEach((m, k) => {
      m.open = k === 0 ? sg.from : Math.max((inside[k - 1].open ?? inside[k - 1].from) + 1, m.from - lead);
    });
  }
}

/**
 * Layout changes the plan makes between the speaker and the graphics (b-roll cuts and the end card are not
 * counted: budgetChanges), and how many it may make: about LIMITS.changesPer30s per 30 s, at least 2, and at
 * least 4 past LIMITS.longShortSec (a second graphics stretch). `broll` counts the b-roll shots, against their own allowance.
 */
export function changeBudget(segs: Seg[], duration: number, fps: number): { changes: number; allowed: number; broll: number; brollAllowed: number } {
  const changes = budgetChanges({ layouts: segs }).length;
  const long = duration / fps > LIMITS.longShortSec;
  const allowed = Math.max(long ? 4 : 2, Math.round((LIMITS.changesPer30s * duration) / fps / 30));
  const broll = segs.filter((s) => s.layout === "broll").length;
  return { changes, allowed, broll, brollAllowed: LIMITS.brollShotsMax + (long ? 1 : 0) };
}

/**
 * A b-roll shot's framing from its plan, checked: the focus inside the frame, a zoom of 1 to LIMITS.brollZoomMax,
 * a lift of 0 to LIMITS.brollLiftMax, a start inside the clip, and (when the file's length is known) footage for
 * the whole shot from `start_s`.
 */
function mediaFraming(pm: PlanMoment, info: { w: number; h: number; duration: number } | null, shotSec: number,
  err: (what: string, k?: ProblemKind) => void, warn: (what: string, k?: ProblemKind) => void): Partial<NonNullable<Moment["media"]>> {
  const md = pm.media!;
  const out: Partial<NonNullable<Moment["media"]>> = {};
  if (md.focus) {
    const x = md.focus.x, y = md.focus.y ?? 0.5;
    if (!(x >= 0 && x <= 1 && y >= 0 && y <= 1)) err(`${pm.id}: media.focus {x: ${x}, y: ${y}} must be fractions of the frame, 0 to 1`, "media");
    else out.focus = { x, y };
  }
  if (md.zoom !== undefined) {
    if (!(md.zoom >= 1 && md.zoom <= LIMITS.brollZoomMax)) err(`${pm.id}: media.zoom ${md.zoom}: 1 to ${LIMITS.brollZoomMax} (a closer zoom turns soft)`, "media");
    else out.zoom = md.zoom;
  }
  if (md.lift !== undefined) {
    if (!(md.lift >= 0 && md.lift <= LIMITS.brollLiftMax)) err(`${pm.id}: media.lift ${md.lift}: 0 to ${LIMITS.brollLiftMax} (a gentle lift for a very dark clip; more washes it out)`, "media");
    else out.lift = md.lift;
  }
  const start = md.start_s ?? 0;
  if (start < 0) err(`${pm.id}: media.start_s ${start} is before the clip's start`, "media");
  if (info) {
    if (info.w && info.h) Object.assign(out, { w: info.w, h: info.h });
    if (info.duration > 0 && start + shotSec > info.duration + 0.05) {
      err(`${pm.id}: the shot needs ${shotSec.toFixed(1)} s of footage from ${start} s but the clip is ${info.duration.toFixed(1)} s long: start it earlier (media.start_s at most ${Math.max(0, info.duration - shotSec).toFixed(1)})`, "media");
    }
    if (info.w > info.h && !md.focus && pm.layout === "broll") {
      warn(`${pm.id}: landscape b-roll is cropped to its centre ${Math.round((100 * (info.h * 9 / 16)) / info.w)} % of the width: check the stills, and set media.focus {x, y} on the subject (from mk libraries --frames)`, "media");
    }
  }
  return out;
}

/** Capitalised words inside a sentence: names of things (not "I", not the first word of a sentence). */
function namesIn(ws: { w: string }[], firstStartsSentence: boolean): string[] {
  const out: string[] = [];
  ws.forEach((w, k) => {
    const t = w.w.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9']+$/g, "");
    const starts = k === 0 ? firstStartsSentence : SENTENCE_END.test(ws[k - 1].w);
    if (/^[A-Z][A-Za-z0-9]/.test(t) && !/^I('|$)/.test(t) && !starts && !out.includes(t)) out.push(t);
  });
  return out;
}

/** Words that never start or carry a concrete phrase on their own: helpers, common verbs and fillers. */
const PHRASE_STOP = new Set([
  ...FUNCTION_WORDS, "fix", "open", "increase", "keep", "make", "makes", "get", "gets", "got", "take", "give", "set",
  "find", "found", "bring", "add", "mean", "means", "think", "know", "want", "need", "needs", "tell", "buy", "help",
  "book", "go", "goes", "going", "gone", "come", "say", "says", "said", "see", "look", "let", "put", "try", "use",
  "follow", "following", "refer", "wait", "waits", "show", "start", "work", "works", "pick",
  "first", "second", "third", "number", "many", "much", "few", "fewer", "other", "else", "someone", "somebody",
  "something", "anything", "everything", "everyone", "everybody", "nobody", "one", "ones", "sure", "better", "worth",
  "clear", "everyday", "thing", "things", "way", "lot", "kind", "people", "situation", "case", "cases", "point",
  "hear", "hearing", "money", "hassle", "don't", "can't", "won't", "isn't", "doesn't", "never",
]);

/**
 * Concrete phrases a graphic could show: runs of two or more content words ("delivery slots", "warehouse
 * capacity", "a short list of partners" as "short list of partners"), the ones in a spoken list first.
 */
export function concretePhrases(ws: { w: string }[]): string[] {
  const listy: string[] = [], other: string[] = [];
  let run: string[] = [];
  let content = 0;
  let startK = 0;
  const bare = (w: string) => w.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9']+$/g, "");
  const isContent = (w: string) => {
    const t = norm(w);
    return /^[a-z][a-z'-]*$/.test(t) && !PHRASE_STOP.has(t) && !isNumberToken(t) && (t.length >= 3 || /^[A-Z]{2,}$/.test(bare(w)));
  };
  const flush = (endK: number) => {
    while (run.length && norm(run[run.length - 1]) === "of") run.pop();
    if (content >= 2) {
      const before = ws[startK - 1]?.w ?? "";
      const after = norm(ws[endK + 1]?.w ?? "");
      const inList = /,$/.test(ws[endK]?.w ?? "") || /,$/.test(before) || ["or", "and"].includes(after) || ["or", "and"].includes(norm(before));
      const p = run.join(" ");
      if (![...listy, ...other].includes(p)) (inList ? listy : other).push(p);
    }
    run = [];
    content = 0;
  };
  ws.forEach((x, k) => {
    const w = x.w;
    if (isContent(w)) {
      if (!run.length) startK = k;
      run.push(bare(w));
      content++;
    } else if (norm(w) === "of" && content && ws[k + 1] && isContent(ws[k + 1].w) && !/[,.;:?!]$/.test(ws[k - 1]?.w ?? "")) {
      run.push("of");
      return;
    } else {
      flush(k - 1);
      return;
    }
    if (/[,.;:?!]["')\]]*$/.test(w)) flush(k);
  });
  flush(ws.length - 1);
  return [...listy, ...other];
}

/**
 * Full-screen speaker stretches longer than LIMITS.speakerMaxSec, each with what is named in it that a graphic
 * could show: numbers with their units (never a bare number word such as "one" or "three"), concrete phrases
 * (the items of a spoken list first), the brief's key words, and names.
 */
export function longSpeakerStretches(segs: Seg[], words: { w: string; from: number }[], fps: number, keyWords: string[] = []):
  { from: number; to: number; concrete: string[] }[] {
  const out: { from: number; to: number; concrete: string[] }[] = [];
  for (const sg of segs) {
    if (sg.layout !== "speaker" || (sg.to - sg.from) / fps <= LIMITS.speakerMaxSec) continue;
    const k0 = words.findIndex((w) => w.from >= sg.from);
    const inside = words.filter((w) => w.from >= sg.from && w.from < sg.to);
    const concrete = [
      ...numberTexts(inside).filter((t) => /\d/.test(t) || t.split(/\s+/).length >= 2),
      ...concretePhrases(inside),
      ...keyWords.filter((k) => !numbersIn(k).length && findPhrase(inside, k) >= 0),
      ...namesIn(inside, k0 <= 0 || SENTENCE_END.test(words[k0 - 1].w)).filter((n) => n.length >= 3),
    ];
    out.push({ from: sg.from, to: sg.to, concrete: [...new Set(concrete)].slice(0, 5) });
  }
  return out;
}

/**
 * The framing steps that fill one gap (t0, t1) longer than `max` from the sorted `pool` of allowed frames: a path
 * where every hop is between `min` and `max`, with the fewest steps and then each hop nearest `target`. A greedy
 * pick could leave a hole a different pick would fill; when no path covers the gap, the greedy picks fill what they can.
 */
export function fillGap(t0: number, t1: number, pool: number[], min: number, max: number, target: number): number[] {
  const nodes = [t0, ...pool, t1];
  const best: ({ n: number; dev: number; prev: number } | null)[] = nodes.map((_, k) => (k === 0 ? { n: 0, dev: 0, prev: -1 } : null));
  for (let b = 1; b < nodes.length; b++) {
    for (let a = 0; a < b; a++) {
      const hop = nodes[b] - nodes[a];
      if (!best[a] || hop > max || hop < min) continue;
      const n = best[a]!.n + (b < nodes.length - 1 ? 1 : 0);
      const dev = best[a]!.dev + (b < nodes.length - 1 ? Math.abs(hop - target) : 0);
      const cur = best[b];
      if (!cur || n < cur.n || (n === cur.n && dev < cur.dev)) best[b] = { n, dev, prev: a };
    }
  }
  const last = nodes.length - 1;
  if (best[last]) {
    const out: number[] = [];
    for (let k = best[last]!.prev; k > 0; k = best[k]!.prev) out.unshift(nodes[k]);
    return out;
  }
  const out: number[] = [];
  let at = t0;
  while (t1 - at > max) {
    const near = pool.filter((c) => c > at + min && c < at + max);
    if (!near.length) break;
    at = near.reduce((x, c) => (Math.abs(c - (at + target)) < Math.abs(x - (at + target)) ? c : x));
    out.push(at);
  }
  return out;
}

/**
 * Hard framing steps in long full-screen stretches, on sentence starts and joins, so something changes every few
 * seconds. `forced` frames (the plan's `framing_at`) are steps too, and the automatic ones fill the gaps around
 * them (`auto` false: only the forced ones, plus the step back for a loop); the framing alternates between normal
 * and closer in time order.
 */
export function framingSteps(events: number[], candidates: number[], segs: Seg[], duration: number, fps: number, step: number, loop: boolean,
  forced: number[] = [], auto = true): { at: number; zoom: number }[] {
  const target = PACE.targetGapSec * fps, max = PACE.maxGapSec * fps, min = 2 * fps;
  const ev = [...new Set([0, ...events, ...forced, duration])].sort((a, b) => a - b);
  const inSpeaker = (f: number) => segs.some((s) => s.layout === "speaker" && f >= s.from + fps && f < s.to - fps);
  const ats: number[] = [...forced];
  for (let i = 0; i + 1 < ev.length; i++) {
    const t0 = ev[i];
    const t1 = ev[i + 1];
    if (t1 - t0 <= max || !auto) continue;
    ats.push(...fillGap(t0, t1, candidates.filter((c) => c > t0 + min && c < t1 - min && inSpeaker(c)), min, max, target));
  }
  const steps: { at: number; zoom: number }[] = [];
  let zoom = 1;
  for (const at of [...new Set(ats)].sort((a, b) => a - b)) {
    zoom = zoom === 1 ? step : 1;
    steps.push({ at, zoom });
  }
  if (loop && zoom !== 1 && steps.length) {
    const last = steps[steps.length - 1].at;
    const back = candidates.filter((c) => c > last + min && inSpeaker(c)).pop();
    if (back !== undefined) steps.push({ at: back, zoom: 1 });
    else steps.pop();
  }
  return steps;
}

export function derive(inp: DeriveInput): Derived {
  const { clip, plan, words, look, settings: s } = inp;
  const fps = inp.cut.fps;
  const duration = inp.cut.frames;
  const P: Problem[] = [];
  let kind: ProblemKind = "hook";
  const err = (what: string, k: ProblemKind = kind) => P.push({ level: "error", what, kind: k });
  const warn = (what: string, k: ProblemKind = kind) => P.push({ level: "warn", what, kind: k });
  const said = spokenNumbers(words);
  const sec = (f: number) => (f / fps).toFixed(1) + " s";

  if (plan.hash && clip.hash && plan.hash !== clip.hash) warn(`the clip changed since this plan was written (hash ${plan.hash} -> ${clip.hash}): check the anchors`);

  // hook
  const hookText = plan.hook.text.trim();
  if (!hookText) err("hook: no text");
  if (hookText.length > s.hook.max_chars) err(`hook: ${hookText.length} characters (max ${s.hook.max_chars})`);
  // the hook title is the short's own headline: any plain words, the workspace's audience words, but every
  // number and every name in it said in the clip
  const clipToks = new Set(words.map((w) => norm(fixToken(w.w, s.fixes))).concat(words.map((w) => norm(w.w))));
  const audience = new Set((s.hook.audience_words || []).flatMap((a) => toks(a)));
  const names = unsaidNames(hookText, clipToks, audience);
  if (names.length) warn(`hook: names the clip never says: ${names.join(", ")} (the title may use plain words and the audience words in the settings, hook.audience_words; every name, number and claim comes from the clip)`);
  if (plan.hook.accent && plan.hook.accent.trim().length > HOOK_ACCENT_SHARE * hookText.length) warn(`hook: the accent "${plan.hook.accent}" lights most of the title: light only the good part (a word or two)`);
  for (const n of unsaidNumbers(hookText, said)) err(`hook: the number ${n} is never said in the clip`, "numbers");
  const hookLines = titleLines(hookText, look.hook.size, SAFE.w - (look.hook.plate ? 56 : 0), look.hook.weight);
  if (hookLines.some((l) => wrapLines(l, look.hook.size, SAFE.w - (look.hook.plate ? 56 : 0), look.hook.weight).length > 1)) {
    err(`hook: does not fit two lines at ${look.hook.size} px`);
  }
  if (hookLines.length > HOOK.maxLines) err(`hook: needs ${hookLines.length} lines at ${look.hook.size} px (max ${HOOK.maxLines})`);
  if (plan.hook.accent && !hookText.toLowerCase().includes(plan.hook.accent.toLowerCase())) warn(`hook: accent "${plan.hook.accent}" is not in the hook`);
  if (plan.hook.accent && isCostOrLoss(plan.hook.accent)) err(`hook: accent "${plan.hook.accent}" is a cost or loss, never in the good colour`);

  // structure
  kind = "moments";
  const stack = plan.structure === "stack";
  const reward: "graphics" | "speaker" = plan.reward === "speaker" ? "speaker" : "graphics";
  if (plan.structure && plan.structure !== "stack" && plan.structure !== "classic") err(`structure "${plan.structure}": classic or stack`);
  if (!stack && plan.reward) warn(`reward "${plan.reward}" applies to the stack structure only (structure: "stack")`);
  if (plan.motion && plan.motion !== "calm" && plan.motion !== "playful") err(`motion "${plan.motion}": calm or playful`);
  if (stack) {
    for (const pm of plan.moments) {
      if (pm.layout === "broll" || pm.layout === "graphic") err(`${pm.id}: the stack structure has one move and one stage: no full-screen ${pm.layout === "broll" ? "b-roll" : "graphic"} (draw it on the stage, or use the classic structure)`);
    }
    if (!plan.moments.length) err("the stack structure needs its graphic moments: one for each idea of the retain (and the reward)");
    if (!stackPlacement({ w: inp.video.w, h: inp.video.h }, { x: clip.face?.x ?? 0.5, y: clip.face?.y ?? 0.4 }).fits) {
      err(`the face sits too low in the footage (y ${(clip.face?.y ?? 0.4).toFixed(3)} of the frame) for the stack: no zoom up to ${STACK.maxZoom} fits it between the speaker window's top and the caption band, so the captions would cover it: use the classic structure for this short`);
    }
  }
  if (!stack && s.maker?.structure === "stack" && stackPlacement({ w: inp.video.w, h: inp.video.h }, { x: clip.face?.x ?? 0.5, y: clip.face?.y ?? 0.4 }).fits) {
    warn(`the settings ask for the stack structure (maker.structure); this plan is classic (say why in notes, or set "structure": "stack")`);
  }

  // moments
  const moments: Moment[] = [];
  const grace = Math.round(0.5 * fps);
  for (const pm of plan.moments) {
    const i0 = findPhrase(words, pm.from, 0, pm.from_n ?? 1);
    if (i0 < 0) {
      err(`${pm.id}: "from" phrase not said: "${pm.from}"`, "anchors");
      continue;
    }
    const i1s = findPhrase(words, pm.to, i0);
    if (i1s < 0) {
      err(`${pm.id}: "to" phrase not said after "from": "${pm.to}"`, "anchors");
      continue;
    }
    const i1 = i1s + toks(pm.to).length - 1;
    const from = words[i0].from;
    const to = Math.min(duration, words[i1].to + grace);
    const builds: Record<string, number> = {};
    let cursor = i0;
    for (const bp of pm.builds || []) {
      const k = findPhrase(words, bp, cursor);
      if (k < 0 || words[k].from > to) err(`${pm.id}: build "${bp}" not said inside the moment`, "anchors");
      else {
        builds[bp] = words[k].from;
        cursor = k;
      }
    }
    for (const t of pm.text || []) for (const n of unsaidNumbers(t, said)) err(`${pm.id}: on-screen "${t}": ${n} is never said in the clip`, "numbers");
    const named: Moment["named"] = [];
    for (const nm of pm.named || []) {
      if (!nm.name || !nm.file) {
        err(`${pm.id}: a named entry needs its name and file ({name, file, source})`, "named");
        continue;
      }
      if (inp.fileExists(nm.file)) named.push({ name: nm.name, file: nm.file, source: nm.source || "", src: (inp.namedPath ?? inp.publicPath)(nm.file) });
      if (findPhrase(words, nm.name, 0) < 0) err(`${pm.id}: "${nm.name}" is shown as a real logo or screenshot but never named in the clip`, "named");
      if (!inp.fileExists(nm.file)) err(`${pm.id}: named file missing: ${nm.file}`, "named");
      if (!nm.source) warn(`${pm.id}: "${nm.name}" has no source for the credits`, "named");
    }
    let media: Moment["media"] = null;
    if (pm.media) {
      if (!inp.fileExists(pm.media.file)) err(`${pm.id}: b-roll file missing: ${pm.media.file}`, "media");
      if (!pm.media.credit) (pm.layout === "broll" ? err : warn)(`${pm.id}: b-roll has no credit (the library's credit file, or the service that generated it)`, "media");
      const g = pm.media.generated;
      if (g && (!g.service || !g.approved_by)) err(`${pm.id}: a generated clip needs its service and the user's OK on the cost (generated.service, generated.approved_by)`, "media");
      media = { src: inp.publicPath(pm.media.file), trimBefore: Math.round((pm.media.start_s ?? 0) * fps), credit: pm.media.credit || "", ...mediaFraming(pm, inp.mediaInfo?.(pm.media.file) ?? null, (to - from) / fps, err, warn) };
    }
    if (pm.layout === "broll" && !pm.media) err(`${pm.id}: a b-roll moment needs its footage ("media": {file, start_s, credit})`, "media");
    if ((pm.layout === "graphic" || pm.layout === "broll") && (to - from) / fps > LIMITS.graphicMaxSec) {
      err(`${pm.id}: full-screen ${pm.layout === "broll" ? "b-roll" : "graphic"} lasts ${sec(to - from)} (max ${LIMITS.graphicMaxSec} s): end it sooner, or use the split layout`);
    }
    if (pm.layout === "broll" && ((to - from) / fps < LIMITS.brollMinSec - 0.05 || (to - from) / fps > LIMITS.brollMaxSec + 0.05)) {
      warn(`${pm.id}: b-roll lasts ${sec(to - from)}: a shot of ${LIMITS.brollMinSec} to ${LIMITS.brollMaxSec} s on the phrase that names it reads best`);
    }
    const opensAt = from - Math.round(LAYOUT.leadSec * fps);
    if (opensAt < Math.round(LIMITS.firstPanelSec * fps)) err(`${pm.id}: its panel would show at ${sec(Math.max(0, opensAt))}: the hook owns the first ${LIMITS.firstPanelSec} s (anchor it on a later phrase)`);
    if (pm.layout !== "broll" && pm.media && stack && ((to - from) / fps < LIMITS.brollMinSec - 0.05 || (to - from) / fps > LIMITS.brollMaxSec + 0.05)) {
      warn(`${pm.id}: b-roll in the stack lasts ${sec(to - from)}: a shot of ${LIMITS.brollMinSec} to ${LIMITS.brollMaxSec} s on the phrase that names it reads best`);
    }
    if (pm.layout !== "broll" && !(stack && pm.media) && (to - from) / fps < LIMITS.momentMinSec - 0.05) warn(`${pm.id}: lasts ${sec(to - from)}: a moment needs about ${LIMITS.momentMinSec} s to read (end it at the sentence end)`);
    const tones: Record<string, Highlight["tone"]> = {};
    for (const h of pm.tones || []) {
      if (!(pm.text || []).some((t) => norm(t) === norm(h.words))) warn(`${pm.id}: tone for "${h.words}", which is not in its "text"`, "highlights");
      const pr = goodColourProblem(h, sentenceAround(words, h.words, i0, i1));
      if (pr) (pr.level === "error" ? err : warn)(`${pm.id}: label "${h.words}" in the good colour ${pr.why}: tone "bad" or "plain", or say why in good_because`, "highlights");
      tones[h.words] = h.tone === "good" && pr?.level === "error" ? "plain" : h.tone;
    }
    if (!media && !(pm.text || []).length) warn(`${pm.id}: no "text" listed: list every word and number the graphic shows (an empty list means a picture only)`);
    const layout: Moment["layout"] = stack && (pm.layout === "card" || pm.layout === "stack") ? "stack" : pm.layout === "stack" ? "card" : pm.layout;
    if (!stack && pm.layout === "stack") warn(`${pm.id}: layout "stack" needs structure "stack": drawn in the split layout ("card")`);
    moments.push({ id: pm.id, layout, from, to, idea: pm.idea, builds, text: pm.text || [], tones, named, media });
  }
  moments.sort((a, b) => a.from - b.from);
  for (let i = 1; i < moments.length; i++) {
    // back to back is fine: the moment before gives up its 0.5 s tail; only words said inside both overlap
    if (moments[i].from < moments[i - 1].to - grace) err(`${moments[i - 1].id} and ${moments[i].id} overlap`);
    else if (moments[i].from < moments[i - 1].to) moments[i - 1].to = moments[i].from;
  }
  // b-roll shots are not graphic moments: they have their own allowance
  // a stack's b-roll fills the top: a shot, not a drawn moment (it still takes its place on the stage's timeline)
  const drawn = moments.filter((m) => m.layout !== "broll" && !(m.layout === "stack" && m.media)).length;
  const drawnMax = stack ? LIMITS.stackMomentsMax : LIMITS.momentsMax;
  const shots = moments.filter((m) => m.layout === "broll" || (m.layout === "stack" && m.media)).length;
  const long = duration / fps > LIMITS.longShortSec;
  const shotsMax = LIMITS.brollShotsMax + (long ? 1 : 0);
  if (drawn < LIMITS.momentsMin && !shots) warn("no graphic moment: the light default is 1 to 3");
  if (drawn > drawnMax) warn(`${drawn} graphic moments (b-roll not counted): ${stack ? `the stack carries at most about ${drawnMax}` : "the light default is 1 to 3"}`);
  if (shots > shotsMax) warn(`${shots} b-roll shots: the light default is at most ${shotsMax}${long ? ` past ${LIMITS.longShortSec} s` : ""}`, "media");

  const layouts = stack ? stackTimeline(moments, duration, fps, reward) : layoutTimeline(moments, duration, fps);
  if (stack) {
    const back = layouts.find((l, i) => i > 0 && l.layout === "speaker");
    if (back && (back.to - back.from) / fps < STACK.moveSec + 1) warn(`reward on the speaker: only ${sec(back.to - back.from)} after the move back (end the last moment sooner, or keep the reward on the stage: reward "graphics")`);
    const first = layouts.find((l) => l.layout === "stack");
    if (first && first.from / fps > duration / fps / 3) warn(`the stack opens at ${sec(first.from)}: the hook runs a third of the short (move on the end of the hook line)`);
  }
  momentOpens(moments, layouts, fps);
  for (const sg of layouts) {
    if (sg.layout === "card" && (sg.to - sg.from) / fps > LIMITS.cardMaxSec) warn(`speaker small in the card for ${sec(sg.to - sg.from)} from ${sec(sg.from)} (aim for at most ${LIMITS.cardMaxSec} s; one calm graphics stretch is fine, but split a very long one with the speaker full screen between)`);
  }
  const broll = layouts.filter((l) => l.layout === "broll").reduce((n, l) => n + l.to - l.from, 0);
  if (duration && broll / duration > LIMITS.brollShareMax + 0.005) {
    err(`b-roll covers ${sec(broll)} of ${sec(duration)} (${Math.round((100 * broll) / duration)} %): at most about ${Math.round(LIMITS.brollShareMax * 100)} % of the short`, "media");
  }
  const notFull = layouts.filter((l) => l.layout !== "speaker").reduce((n, l) => n + l.to - l.from, 0);
  if (!stack && duration && notFull / duration > LIMITS.notFullShareMax) {
    warn(`the speaker is not full screen for ${sec(notFull)} of ${sec(duration)}: the light default is mostly the speaker (cut or shorten a moment)`);
  }

  // payoff lands on a clean face
  const payoffWords = clip.brief?.payoff_words || [];
  for (const pw of payoffWords) {
    const k = findPhrase(words, pw, 0);
    if (k >= 0 && moments.some((m) => words[k].from >= m.from && words[k].from < m.to && (m.layout === "graphic" || m.layout === "broll"))) {
      warn(`payoff "${pw}" lands during a full-screen ${moments.find((m) => words[k].from >= m.from && words[k].from < m.to)?.layout === "broll" ? "b-roll" : "graphic"}: punchlines land on the speaker`);
    }
  }

  // ending
  kind = "ending";
  const mode: EndMode = plan.end.mode === "cta" || plan.end.mode === "thumbnail" || plan.end.mode === "note" ? plan.end.mode : "loop";
  if (inp.endWanted && inp.endWanted.from !== "default" && inp.endWanted.mode !== mode) {
    warn(`end: the ${inp.endWanted.from} ask for a ${inp.endWanted.mode} ending; this plan has ${mode} (say why in notes, or change end.mode)`);
  }
  const ctaFrames = Math.round((s.end.dur > 0 ? s.end.dur : END.ctaSec) * fps);
  const endFrom = mode === "loop" ? duration : mode === "note" ? Math.max(0, duration - Math.round(END.noteSec * fps)) : Math.max(0, duration - ctaFrames);
  const endLine = mode === "thumbnail" ? (plan.end.line || s.end.line || END.thumbnailLine)
    : mode === "note" ? (plan.end.line || s.end.note || END.noteLine) : plan.end.line || "";
  if (mode === "note" && endLine.length > 40) warn(`end: the note "${endLine}" is ${endLine.length} characters: keep it a short quiet line (about 32)`);
  if (stack && reward === "graphics" && mode === "cta") err("end: a call to action sits in the top zone, which is the stage in a stack: use the thumbnail end card, or reward \"speaker\"");
  if (stack && reward === "speaker" && mode === "thumbnail") err("end: the thumbnail end card takes the stage, which a reward on the speaker has left (that would be a second move): use reward \"graphics\", or a loop or a call to action");
  if (stack && reward === "graphics" && mode === "loop") warn("end: a stack with the reward on the stage ends in the split, so the loop back to the full-screen first frame is not seamless: a thumbnail end card, or reward \"speaker\"");
  if (stack && reward === "graphics" && mode !== "loop" && mode !== "note") {
    // the graphics hold until the end card takes the stage
    for (const m of moments) if (m.to > endFrom) m.to = Math.max(m.from + 1, endFrom);
  }
  if (mode !== "loop") {
    if (mode === "cta" && !plan.end.line) err("end: a call to action needs a line");
    for (const n of unsaidNumbers(`${endLine} ${plan.end.sub ?? ""}`, said)) err(`end: the number ${n} is never said in the clip`, "numbers");
    if (!stack && mode !== "note" && moments.some((m) => m.to > endFrom && m.layout !== "graphic" && m.layout !== "broll")) err(`end: a graphic is still up when the ${mode === "cta" ? "call to action" : "end card"} comes in`);
  }
  if (moments.some((m) => (m.layout === "graphic" || m.layout === "broll") && m.to > duration - fps)) err("the short ends on a full-screen graphic or b-roll: end on the speaker");
  let endImage = "";
  if (mode === "thumbnail") {
    if (!inp.thumbnail) err("end: a thumbnail ending needs the long video's thumbnail image (mk start --thumbnail <file>, or end.thumbnail in the settings)");
    else endImage = inp.thumbnail;
    // the end card is a card stretch of its own: a cut to the speaker in the card, and the thumbnail rises above it
    const lastPanel = [...layouts].reverse().find((l) => l.layout !== "speaker");
    if (!stack && lastPanel && lastPanel.to > endFrom - fps) err(`end: ${lastPanel.moment ?? "a graphic"} leaves less than 1 s before the end card: end it sooner`);
    for (let i = layouts.length - 1; i >= 0; i--) {
      if (layouts[i].from >= endFrom) layouts.splice(i, 1);
      else if (layouts[i].to > endFrom) layouts[i].to = endFrom;
    }
    // in a stack the speaker stays in the bottom and the end card takes the stage (no move)
    layouts.push({ layout: stack ? "stack" : "card", from: endFrom, to: duration, moment: "end" });
  }
  // after the end card is in, so a speaker stretch ends where the end card starts
  kind = "moments";
  for (const st of longSpeakerStretches(layouts, words, fps, clip.brief?.key_words || [])) {
    warn(`the speaker is full screen for ${sec(st.to - st.from)} from ${sec(st.from)} (aim for at most about ${LIMITS.speakerMaxSec} s)` +
      (st.concrete.length ? `: a graphic moment could land on ${st.concrete.map((c) => `"${c}"`).join(", ")}` : ": nothing concrete is named there, framing steps keep the pace"));
  }
  kind = "ending";
  {
    const b = changeBudget(layouts, duration, fps);
    if (b.changes > b.allowed) {
      warn(`${b.changes} layout changes in ${sec(duration)} (between the speaker and the graphics; b-roll cuts and the end card not counted; aim for at most about ${LIMITS.changesPer30s} per 30 s, here ${b.allowed}${duration / fps > LIMITS.longShortSec ? `, a second graphics stretch allowed past ${LIMITS.longShortSec} s` : ""}): group the graphics into one stretch (the speaker full screen for the hook, one split stretch where the graphics change, the speaker full screen for the payoff), or keep the speaker full screen with graphics in a calm area`, "moments");
    }
  }
  if (mode === "loop" && layouts.some((l) => l.layout !== "speaker" && l.to > duration - fps)) {
    warn("end: a loop ends on the speaker full screen; end the last graphic at least 1 s before the end");
  }

  // the close: the tail after the last word (from the cut), the sound's fade (in the cut) and the frame's short
  // ease to the stage colour at the very end (not on a loop: its replay is the close), never over the last word
  const close = inp.cut.end;
  const wordEnd = close ? close.word : words.length ? words[words.length - 1].to : duration;
  const tailF = Math.max(0, duration - wordEnd);
  const fadeF = mode === "loop" ? 0 : Math.max(0, Math.min(Math.round((s.end.fade_s ?? END.fadeSec) * fps), tailF));
  {
    // the reward: the last thing landing on screen (the last moment's last build, or its opening) or the payoff said last
    const cands: { at: number; what: string }[] = [];
    const lastM = [...moments].sort((a, b) => a.from - b.from).pop();
    if (lastM) {
      cands.push({ at: lastM.from, what: `${lastM.id} opening` });
      for (const [k, f] of Object.entries(lastM.builds)) cands.push({ at: f, what: `${lastM.id} build "${k}"` });
    }
    for (const pw of clip.brief?.payoff_words || []) {
      let k = findPhrase(words, pw, 0), last = -1;
      while (k >= 0) {
        last = k;
        k = findPhrase(words, pw, k + 1);
      }
      if (last >= 0) cands.push({ at: words[last].from, what: `payoff "${pw}"` });
    }
    const r = cands.sort((a, b) => b.at - a.at)[0];
    const hold = Math.round(END.rewardHoldSec * fps);
    if (r && duration - r.at < hold) {
      const tailSec = (tailF / fps).toFixed(2);
      const why = !close ? `the cut has no tail after the last word yet (cut again: end.tail_s gives it up to ${END.tailMaxSec} s of the speaker's own footage)`
        : close.frames < close.wanted ? `the tail after the last word is ${tailSec} s: ${close.by === "next sound" || close.by === "next word" ? `the source has no more room (the next ${close.by === "next sound" ? "sound" : "word"} starts${close.next !== null ? ` at ${close.next.toFixed(2)} s` : ""})` : close.by === "source end" ? "the source footage ends there" : "no words file and no readable sound after the last word"}`
        : `the tail after the last word is ${tailSec} s (end.tail_s)`;
      warn(`end: the reward (${r.what}) lands ${sec(duration - r.at)} before the end, under about ${END.rewardHoldSec} s on screen: ${why}; land it on an earlier phrase if it can, else accept it`);
    }
  }

  // hook timing: first second always; leaves before the first panel and the call to action
  kind = "hook";
  const clear = Math.round(HOOK.clearSec * fps);
  const holdSec = s.hook.hold < 0 ? Infinity : s.hook.hold ?? look.hook.holdSec;
  let hookTo = Math.min(duration, Number.isFinite(holdSec) ? Math.round(holdSec * fps) : duration);
  const firstPanel = layouts.find((x) => x.layout !== "speaker");
  // a stack's hook fades over the move's first 0.25 s, before the stage is uncovered
  if (firstPanel) hookTo = Math.min(hookTo, stack && firstPanel.layout === "stack" ? firstPanel.from + Math.round(0.25 * fps) : firstPanel.from - clear);
  if (mode !== "loop") hookTo = Math.min(hookTo, endFrom - clear);
  if (hookTo < fps) err(`hook: on screen only ${sec(Math.max(0, hookTo))}: it needs the first second`);
  hookTo = Math.max(hookTo, Math.min(duration, fps));

  // captions
  kind = "captions";
  const pieceStarts = inp.cut.spans.filter((x) => x.before === "start" || x.before === "piece").map((x) => x.out);
  const karaoke = look.captions.mode !== "keywords";
  const pages = paginate(words, karaoke ? [] : plan.highlights || [], {
    case: s.captions.case,
    pieceStarts,
    maxWords: Math.min(s.captions.max_words, look.captions.maxWords),
    maxChars: s.captions.max_chars,
    breakGap: s.captions.break_gap,
    size: look.captions.size,
    weight: look.captions.weight,
    maxWidth: CAPTIONS.maxWidth,
    fps,
    fixes: s.fixes,
  });
  // the last page stays up through its word and clears before the end's fade (never into it, never past the end)
  const lastPage = pages[pages.length - 1];
  if (lastPage) {
    const spokenTo = lastPage.words[lastPage.words.length - 1]?.to ?? lastPage.to;
    lastPage.to = Math.max(spokenTo, Math.min(lastPage.to, duration - fadeF));
  }
  for (const pp of pageProblems(pages, { maxWords: Math.min(s.captions.max_words, look.captions.maxWords) + 0, maxWidth: CAPTIONS.maxWidth })) {
    (pp.problem.startsWith("orphan") ? warn : err)(`caption ${pp.page + 1} "${pp.text}": ${pp.problem}`);
  }
  kind = "highlights";
  if (karaoke && (plan.highlights || []).length) warn(`captions are karaoke (white, the spoken word lit): the plan's ${plan.highlights.length} highlight(s) are not drawn (the style's SHORTS.captions.mode "keywords" draws them instead)`);
  for (const h of karaoke ? [] : plan.highlights || []) {
    if (findPhrase(words, h.words, 0) < 0) warn(`highlight "${h.words}" is never said word for word`);
    const pr = goodColourProblem(h, sentenceAround(words, h.words, 0));
    if (pr) (pr.level === "error" ? err : warn)(`highlight "${h.words}" ${pr.why}: never in the good colour (tone "bad" or "plain", or say why in good_because)`);
  }
  const lit = pages.filter((p) => p.words.some((w) => w.tone)).length;
  if (pages.length && lit / pages.length > 0.34) warn(`${lit} of ${pages.length} caption pages carry a highlight: keep it to the key and payoff words`);

  // sound effects and the music (kit/sound.ts, references/sound.md)
  kind = "sound";
  const speechLufs = s.audio.lufs;
  const level = (file: string, short: boolean, from = 0, dur = 0) => {
    const l = inp.audioLevel?.(file, from, dur) ?? null;
    const v = l ? (short ? (Number.isFinite(l.momentaryMax) ? l.momentaryMax : l.integrated) : (Number.isFinite(l.integrated) ? l.integrated : l.momentaryMax)) : NaN;
    return Number.isFinite(v) ? v : speechLufs;
  };
  const sfxAt = sfxEvents({ layouts, moments, end: { mode, from: endFrom, line: "", sub: "" }, words, fps, durationInFrames: duration });
  const sfx: ShortData["sfx"] = [];
  const ruled: { frame: number; what: string; gain_db: number }[] = [];
  for (const x of plan.sfx || []) {
    const name = `"${x.file}"${x.role ? ` (${x.role})` : ""}`;
    let at: number | null = null;
    if (x.at && x.on) err(`sound ${name}: give "at" (a spoken phrase) or "on" (an event), not both`);
    else if (x.at) {
      const k = findPhrase(words, x.at, 0);
      if (k < 0) err(`sound ${name}: "at" phrase not said: "${x.at}"`);
      else at = words[k].from;
    } else if (x.on) {
      if (sfxAt[x.on] === undefined) {
        if (x.on === "close" && mode === "loop") warn(`sound ${name}: no "close" on a loop ending (its replay is the close): left out`);
        else err(`sound ${name}: "on": "${x.on}" is not an event of this short (${Object.keys(sfxAt).join(", ") || "none"})`);
      } else at = sfxAt[x.on];
    } else err(`sound ${name}: needs "at" (a spoken phrase) or "on" (move, a moment id, <id>.out, close)`);
    if (!inp.fileExists(x.file)) err(`sound file missing: ${x.file}`);
    if (!x.credit) err(`sound ${name} has no credit (its library's credit, or where the file comes from)`);
    if (at === null) continue;
    at = Math.max(0, Math.min(duration - 1, at + Math.round((x.offset_s ?? 0) * fps)));
    const gain = x.gain_db ?? s.sound.sfx_db;
    ruled.push({ frame: at, what: name, gain_db: gain });
    const lv = inp.audioLevel?.(x.file, 0, 0) ?? null;
    if (lv && lv.truePeak !== undefined && Number.isFinite(lv.truePeak) && lv.truePeak < -40) {
      err(`sound ${name} is nearly silent in its file (peak ${(lv.truePeak ?? 0).toFixed(0)} dBFS): pick another file for this role`);
      continue;
    }
    const vol = Math.pow(10, (speechLufs + gain - level(x.file, true)) / 20);
    if (vol > 4) warn(`sound ${name} is very quiet in its file: it needs ${(20 * Math.log10(vol)).toFixed(0)} dB of gain to sit ${gain} dB under the speech`);
    if (gain > s.sound.music_db - SOUND.sfxUnderMusicDb + 1e-6) warn(`sound ${name}: ${gain} dB under the speech is not under the music (${s.sound.music_db} dB): the order is the speech, then the music, then the sound effects; keep effects at least ${SOUND.sfxUnderMusicDb} dB under the music`);
    sfx.push({ src: (inp.sfxPath ?? inp.publicPath)(x.file), at, volume: Math.min(4, vol), credit: x.credit || "", ...(x.role ? { role: x.role } : {}) });
  }
  const payoff = payoffSpans(words, inp.clip.brief?.payoff_words || []);
  for (const pr of sfxProblems({ at: ruled, fps, hookClear: hookClearFrame(words), payoff, minGapSec: s.sound.sfx_min_gap_s })) (pr.level === "error" ? err : warn)(pr.what);

  let music: ShortData["music"] = null;
  const pm = plan.music as PlanMusic | PlanMusic[] | null | undefined;
  if (Array.isArray(pm)) err(`music: exactly one track per short (the plan lists ${pm.length})`);
  else if (!pm) warn("music: none: every short gets one music track (mk music SH lists the candidates in the rule order)");
  else {
    if (!pm.file) err("music: no file");
    else if (!inp.fileExists(pm.file)) err(`music file missing: ${pm.file}`);
    if (!["long-video", "library", "generated"].includes(pm.source)) err(`music: source "${pm.source}": long-video, library or generated`);
    if (!pm.credit) err(`music "${pm.file}" has no credit (where it comes from and its licence)`);
    if (pm.source === "generated" && !pm.approved_by) err(`music "${pm.file}" is generated: record who approved its price ("approved_by")`);
    const bed = pm.gain_db ?? s.sound.music_db;
    if (bed < SOUND.musicDbRange[0] || bed > SOUND.musicDbRange[1]) warn(`music: ${bed} dB under the speech; aim for 18 to 22 (${SOUND.musicDbRange[0]} to ${SOUND.musicDbRange[1]} accepted)`);
    const start = pm.start_s ?? 0;
    if (start < 0) err(`music: start_s ${start} is before the file's start`);
    const info = pm.file && inp.fileExists(pm.file) ? inp.mediaInfo?.(pm.file) ?? null : null;
    const fileSec = info?.duration ?? 0;
    if (fileSec && start >= fileSec - 1) err(`music: start_s ${start} is at or past the file's end (${fileSec.toFixed(1)} s)`);
    if (fileSec && fileSec - start < duration / fps) warn(`music: ${(fileSec - start).toFixed(1)} s from start_s ${start} for a ${(duration / fps).toFixed(1)} s short: it loops back to the file's start with a ${SOUND.loopXfadeSec} s crossfade (an earlier start_s avoids the loop)`);
    const used = Math.min(duration / fps, fileSec ? fileSec - start : duration / fps);
    const gainDb = speechLufs + bed - (pm.file && inp.fileExists(pm.file) ? level(pm.file, false, Math.max(0, start), Math.max(3, used)) : speechLufs);
    const fadeIn = Math.max(0, Math.min(SOUND.fadeInMaxSec, pm.fade_in_s ?? s.sound.music_fade_in_s));
    if (pm.file) {
      music = {
        src: inp.publicPath(pm.file), file: pm.file, source: pm.source, mood: pm.mood || "", credit: pm.credit || "",
        trim: Math.max(0, Math.round(start * fps)), fileFrames: fileSec ? Math.floor(fileSec * fps) : 0,
        bed: Math.min(4, Math.pow(10, gainDb / 20)), lift: Math.min(4, Math.pow(10, (gainDb + s.sound.music_lift_db) / 20)),
        fadeIn: Math.round(fadeIn * fps),
        fadeOut: Math.max(2, Math.round(Math.max(s.end.sound_fade_s ?? END.soundFadeSec, s.end.fade_s ?? END.fadeSec) * fps)),
        ramp: Math.round(SOUND.rampSec * fps), xfade: Math.round(SOUND.loopXfadeSec * fps),
        speech: speechRegions(words, Math.round(SOUND.liftGapSec * fps)),
      };
    }
  }

  // framing steps for pace
  kind = "pace";
  const events: number[] = [hookTo];
  for (const sg of layouts) events.push(sg.from, sg.to);
  for (const m of moments) events.push(m.from, ...Object.values(m.builds));
  if (mode !== "loop") events.push(endFrom);
  const candidates = [...new Set([...sentenceStarts(words), ...inp.cut.joins])].sort((a, b) => a - b);
  // framing steps the plan asks for, on spoken phrases in a full-screen speaker stretch
  const forced: number[] = [];
  for (const ph of plan.framing_at || []) {
    const k = findPhrase(words, ph, 0);
    if (k < 0) {
      err(`framing_at: "${ph}" is not said`, "anchors");
      continue;
    }
    const f = words[k].from;
    if (!layouts.some((sg) => sg.layout === "speaker" && f >= sg.from && f < sg.to)) warn(`framing_at "${ph}" (${sec(f)}) is not in a full-screen speaker stretch: left out`);
    else forced.push(f);
  }
  const framing = plan.framing === "none" && !forced.length ? [] :
    framingSteps(events, candidates, layouts, duration, fps, s.maker.framing_step, mode === "loop", forced, plan.framing !== "none");
  const all = [...new Set([0, ...events, ...framing.map((f) => f.at), duration])].filter((f) => f >= 0 && f <= duration).sort((a, b) => a - b);
  for (let i = 0; i + 1 < all.length; i++) {
    const gap = (all[i + 1] - all[i]) / fps;
    // the opening, while the hook title is up the whole time, may run a little longer
    const hookOpen = all[i] === 0 && hookTo >= all[i + 1] - 1 && gap <= PACE.hookGapSec + 0.01;
    if (gap > PACE.maxGapSec + 0.01 && !hookOpen) warn(`nothing changes on screen for ${gap.toFixed(1)} s from ${sec(all[i])} (aim for every 2 to ${PACE.maxGapSec} s)`);
  }

  // framing that keeps the face clear of the hook
  const hr = hookRect(hookLines.length, look.hook.size, look.hook.plate);
  const minFaceTop = bottom(hr) + 24;
  const zoom = speakerZoomFor({ w: inp.video.w, h: inp.video.h }, clip.face, minFaceTop);

  const data: ShortData = {
    id: clip.id,
    fps,
    width: 1080,
    height: 1920,
    durationInFrames: duration,
    video: inp.video,
    face: { x: clip.face?.x ?? 0.5, y: clip.face?.y ?? 0.4 },
    speaker: { zoom, minFaceTop },
    hook: { text: hookText, accent: plan.hook.accent || "", from: 0, to: hookTo, lines: hookLines },
    layouts,
    moments,
    framing,
    pages,
    sfx,
    music,
    end: { mode, from: endFrom, line: endLine, sub: plan.end.sub || "", image: endImage, fade: fadeF },
    change: { crossfade: look.layoutChange === "crossfade" && !stack ? Math.round(LAYOUT.crossfadeSec * fps) : 0 },
    structure: { type: stack ? "stack" : "classic", reward },
    motion: plan.motion === "playful" ? "playful" : "calm",
    source: inp.source ? {
      src: inp.source.src, w: inp.source.w, h: inp.source.h,
      spans: inp.cut.spans.map((x) => ({ out: x.out, frames: x.b - x.a, at: Math.max(0, (x.a + x.shift) / fps - inp.source!.start) })),
    } : null,
    holds: (inp.holds || []).filter((h) => h.from < duration),
    words: words.map((w) => ({ w: fixToken(w.w, s.fixes), from: w.from, to: w.to })),
  };
  return { data, problems: P };
}

export function readPlan(file: string): Plan {
  const p = JSON.parse(fs.readFileSync(file, "utf8")) as Plan;
  p.moments = p.moments || [];
  p.highlights = p.highlights || [];
  p.sfx = p.sfx || [];
  p.framing = p.framing || "auto";
  return p;
}

export const planPath = (mk: string, id: string) => path.join(mk, id, "plan.json");

/**
 * Numbers that may be shown by graphics code: string literals and JSX text holding a digit, minus what looks
 * like a style value, a file name, SVG geometry (`d=`, `viewBox=`, `points=`, `transform=` and the like) or a
 * piece of code. A heuristic for a warning; the plan's `text` list is what the check trusts.
 */
/** Props and style keys whose string never renders as text. */
const CODE_KEYS = "filter|backdropFilter|WebkitBackdropFilter|clipPath|WebkitClipPath|mask|maskImage|WebkitMaskImage|transform|transformOrigin|background|backgroundImage|boxShadow|textShadow|fontFamily|fontVariantNumeric|fontFeatureSettings|gridTemplateColumns|gridTemplateRows|gridArea|transition|animation|mixBlendMode|src|href|xlinkHref|name|icon|file|className|id|key|fill|stroke";
const SVG_ATTRS = "d|viewBox|points|transform|path|x|y|x1|x2|y1|y2|cx|cy|r|rx|ry|dx|dy|width|height|offset|strokeDasharray|stroke-dasharray|strokeDashoffset|pathLength|gradientTransform|preserveAspectRatio";

export function numbersInSource(src: string): { text: string; values: number[] }[] {
  const out: { text: string; values: number[] }[] = [];
  const strip = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "")
    // SVG geometry attributes, as a plain string or a string or template in braces
    .replace(new RegExp(`\\b(?:${SVG_ATTRS})\\s*=\\s*(["'])[\\s\\S]*?\\1`, "g"), "")
    .replace(new RegExp(`\\b(?:${SVG_ATTRS})\\s*=\\s*\\{\\s*(["'\`])[\\s\\S]*?\\1\\s*\\}`, "g"), "")
    // strings that never render as text: style values (filters, clip paths, masks, transforms, backgrounds),
    // file and icon names (src, href, name, icon, file props) and the arguments of asset and icon helpers
    .replace(new RegExp(`\\b(?:${CODE_KEYS})\\s*[:=]\\s*\\{?\\s*(["'\`])(?:\\\\.|(?!\\1)[^\\n])*?\\1`, "g"), "")
    .replace(/\b(?:staticFile|styleAsset|require|import|[A-Z][A-Z0-9_]*|[a-z]*(?:[Ii]con|[Ff]ile|[Aa]sset|[Ss]rc|[Uu]rl))\(\s*(["'`])(?:\\.|(?!\1)[^\n])*?\1/g, "");
  const lits = [...strip.matchAll(/(["'`])((?:\\.|(?!\1).)*?)\1/g)].map((m) => m[2]);
  // JSX text: between a tag's ">" (not an arrow "=>" or a comparison) and the next "<"
  const jsx = [...strip.matchAll(/(?<![=\-\s])>([^<>{}]*\d[^<>{}]*)</g)].map((m) => m[1]);
  const styleLike = /px|deg|rgba?\(|hsla?\(|#[0-9a-f]{3,8}\b|translate|scale\(|rotate|cubic|calc\(|\b(?:brightness|invert|saturate|contrast|grayscale|sepia|hue-rotate|drop-shadow|blur|opacity|polygon|inset|circle|ellipse|path|(?:linear|radial|conic)-gradient|url|var|matrix|perspective|skew|steps|minmax|repeat)\(|^\s*-?\d+(\.\d+)?%?\s*$|^\s*(-?\d+(\.\d+)?%?\s+)+-?\d+(\.\d+)?%?\s*$|\.(png|jpe?g|svg|webp|mp4|webm|mov|wav|mp3|json)$|^\.{0,2}\/|\$\{/i;
  // SVG path data or a point list: commands and numbers only ("M16 98 C16 70 ...", "0,0 10,20")
  const pathLike = /^\s*[MmLlHhVvCcSsQqTtAaZz]\s*-?\d[\sMmLlHhVvCcSsQqTtAaZz\d.,-]*$|^\s*-?\d+(\.\d+)?\s*,\s*-?\d[\d.,\s-]*$/;
  // a fragment of code caught between two quotes in different places
  const codeLike = /[;{}=]|\breturn\b|=>|\n|\(\s*$|^\s*\)/;
  // an id or a file name: letters then digits ("profile2-user", "h264", "item-3")
  const idLike = /^\s*[A-Za-z][\w]*(?:[-_][\w]+)*\s*$/;
  for (const t of [...lits, ...jsx]) {
    if (!/\d/.test(t) || styleLike.test(t) || codeLike.test(t)) continue;
    if (idLike.test(t) && /[A-Za-z][-_]?\d/.test(t) && !/\s/.test(t.trim())) continue;
    if (pathLike.test(t)) continue;
    const values = numbersIn(t);
    if (values.length) out.push({ text: t.trim(), values });
  }
  return out;
}
