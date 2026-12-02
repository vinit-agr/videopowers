/**
 * Caption pages: up to max_words words, one line that fits, never a number split from its unit, never a page
 * ending on "the" or "to", no orphan words, and highlights only on the key and payoff words the plan names
 * (a cost or a loss never in the "good" colour). Also the SRT file.
 */
import { CAPTIONS } from "../templates/studio/src/runtime/defaults";
import { estimateWidth } from "../templates/studio/src/runtime/metrics";
import type { CaptionPage, Tone } from "../templates/studio/src/runtime/types";
import type { OutWord } from "./cut";
import { fixToken, GLUE_AFTER, isCostOrLoss, isCountedWord, isNumberToken, isUnit, joinSplitWords, norm, SENTENCE_END } from "./words";

export type PageOptions = {
  maxWords: number;
  maxChars: number;
  breakGap: number;
  size: number;
  weight: number;
  maxWidth: number;
  fps: number;
  fixes: Record<string, string>;
  /** "sentence": the first word of every sentence and of every piece starts with a capital. Else as said. */
  case?: string;
  /** Frames where a piece of the clip starts (a piece may start mid-sentence). */
  pieceStarts?: number[];
};

export type Highlight = { words: string; tone: "good" | "bad" | "plain"; good_because?: string };

const TENS = new Set(["twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"]);
const ONES = new Set(["one", "two", "three", "four", "five", "six", "seven", "eight", "nine"]);
const SCALE_WORDS = new Set(["hundred", "thousand", "million", "billion", "k"]);

/** "twenty five", "three hundred", "25 thousand": one number said in several words. */
export function numberContinues(prev: string, next: string): boolean {
  const a = norm(prev), b = norm(next);
  if (SCALE_WORDS.has(b)) return true;
  if (TENS.has(a) && ONES.has(b)) return true;
  if ((a === "hundred" || a === "thousand" || a === "million") && (TENS.has(b) || ONES.has(b) || b === "and")) return true;
  return false;
}

/**
 * Units: a number with its unit, or with the word or two it counts ("5 enquiries", "100 website visitors"), or with the next
 * number word, or "1 in 5", stays one unit.
 */
export function units(words: OutWord[]): OutWord[][] {
  const out: OutWord[][] = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const last = out[out.length - 1];
    const prev = last?.[last.length - 1];
    const glue = prev && !SENTENCE_END.test(prev.w) && !/[,;:]$/.test(prev.w) && (
      (isNumberToken(prev.w) && (isUnit(w.w) || numberContinues(prev.w, w.w) || isCountedWord(w.w))) ||
      // a compound noun after a number: "100 website visitors", "3 intake forms"
      (last.length >= 2 && isNumberToken(last[last.length - 2].w) && isCountedWord(prev.w) && isCountedWord(w.w)) ||
      (norm(prev.w) === "in" && last.length >= 2 && isNumberToken(last[last.length - 2].w) && isNumberToken(w.w)) ||
      (isNumberToken(prev.w) && norm(w.w) === "in" && isNumberToken(words[i + 1]?.w ?? ""))
    );
    if (glue) last.push(w);
    else out.push([w]);
  }
  return out;
}

/**
 * Lines for a title (the hook): one line when it fits, else two balanced lines that never split a number group
 * and never end the first line on a glue word.
 */
export function titleLines(title: string, size: number, maxWidth: number, weight = 800): string[] {
  const toks = title.split(/\s+/).filter(Boolean);
  if (estimateWidth(title, size, weight) <= maxWidth || toks.length < 2) return [title];
  const fake = toks.map((w, i) => ({ w, s: i, e: i + 0.5, from: i, to: i + 1 }));
  const groups = units(fake).map((u) => u.map((x) => x.w).join(" "));
  let best: { score: number; lines: string[] } | null = null;
  for (let k = 1; k < groups.length; k++) {
    const a = groups.slice(0, k).join(" "), b = groups.slice(k).join(" ");
    const last = groups[k - 1].split(" ").pop()!;
    const wa = estimateWidth(a, size, weight), wb = estimateWidth(b, size, weight);
    const score = Math.max(wa, wb) + (GLUE_AFTER.has(norm(last)) ? maxWidth : 0) + (Math.max(wa, wb) > maxWidth ? 10 * maxWidth : 0);
    if (!best || score < best.score) best = { score, lines: [a, b] };
  }
  return best ? best.lines : [title];
}

const text = (ws: OutWord[], fixes: Record<string, string>) => ws.map((w) => fixToken(w.w, fixes)).join(" ");

/**
 * Break the words into phrases at sentence ends and pauses of at least breakGap. A pause right after a glue
 * word ("of", "the", "your") does not break: the glue word belongs with what follows. Nor does a pause under a
 * second before a sentence's last word ("more [pause] inquiries."): alone, that word would be an orphan page.
 */
function phrases(us: OutWord[][], o: PageOptions): OutWord[][][] {
  const out: OutWord[][][] = [];
  let cur: OutWord[][] = [];
  for (const u of us) {
    const prevUnit = cur[cur.length - 1];
    const prev = prevUnit?.[prevUnit.length - 1];
    const glue = prev && prevUnit.length === 1 && GLUE_AFTER.has(norm(prev.w));
    const gap = prev ? u[0].s - prev.e : 0;
    const lastWord = u.length === 1 && SENTENCE_END.test(u[0].w) && gap < 1;
    if (prev && (SENTENCE_END.test(prev.w) || (!glue && !lastWord && gap >= o.breakGap))) {
      out.push(cur);
      cur = [];
    }
    cur.push(u);
  }
  if (cur.length) out.push(cur);
  return out;
}

function fits(ws: OutWord[], o: PageOptions, chars = o.maxChars): boolean {
  const t = text(ws, o.fixes);
  return t.length <= chars && estimateWidth(t, o.size, o.weight) <= o.maxWidth;
}

const endsOnGlue = (p: OutWord[][]) => {
  const u = p[p.length - 1];
  return u.length === 1 && GLUE_AFTER.has(norm(u[0].w)) && !SENTENCE_END.test(u[0].w);
};

/**
 * Pack one phrase's units into pages. A search over every way to break the phrase, so the rules hold together
 * instead of one fix undoing another: each page within the word limit and the width (a single unit that is
 * too long stands alone), never ending on a glue word, no one-word page inside the phrase when any other
 * break exists; among the rest, the fewest and most even pages.
 */
function packPhrase(ph: OutWord[][], o: PageOptions): OutWord[][][] {
  const n = ph.length;
  const words = (a: number, b: number) => ph.slice(a, b).reduce((k, u) => k + u.length, 0);
  const HARD = 1e6;
  const cost = (a: number, b: number): number => {
    const page = ph.slice(a, b);
    const wc = words(a, b);
    // a page holding a number group may run up to two words (and a quarter of the characters) past the limit,
    // at a price, so a glue word before it ("per 100 website visitors") has somewhere to go
    const numberPage = page.some((u) => u.some((w) => isNumberToken(w.w)));
    const maxW = numberPage ? o.maxWords + 2 : o.maxWords;
    // any page may run up to about 30 % past the characters (the runtime shrinks it, down to CAPTIONS.minScale), at a
    // price below a one-word page's, so a sentence's last word ("your team's calendar.") is never left alone
    const roomy = { ...o, maxWidth: o.maxWidth / CAPTIONS.minScale };
    if (b - a > 1 && (wc > maxW || !fits(page.flat(), roomy, Math.round(o.maxChars * (numberPage ? 1.6 : 1.3))))) return Infinity;
    let c = 1000;
    if (wc > o.maxWords) c += 3000 * (wc - o.maxWords);
    if (b - a > 1 && !fits(page.flat(), o)) c += numberPage ? 3000 : 4000;
    if (b < n && endsOnGlue(page)) c += HARD;
    if (wc === 1 && n > 1) c += 5000;
    const slack = Math.max(0, o.maxWords - wc);
    return c + slack * slack;
  };
  const best: number[] = new Array(n + 1).fill(Infinity);
  const from: number[] = new Array(n + 1).fill(-1);
  best[0] = 0;
  for (let b = 1; b <= n; b++) {
    for (let a = Math.max(0, b - o.maxWords - 2); a < b; a++) {
      if (!Number.isFinite(best[a])) continue;
      const c = best[a] + cost(a, b);
      if (c < best[b]) {
        best[b] = c;
        from[b] = a;
      }
    }
  }
  const pages: OutWord[][][] = [];
  for (let b = n; b > 0; b = from[b]) pages.unshift(ph.slice(from[b], b));
  return pages;
}

const capFirst = (w: string) => w.replace(/^([^A-Za-z0-9]*)([a-z])/, (_, a: string, c: string) => a + c.toUpperCase());

/** Sentence case: capitalise the first word of the short, of every sentence and of every piece. */
export function sentenceCase(words: OutWord[], pieceStarts: number[] = []): OutWord[] {
  const starts = new Set(pieceStarts);
  return words.map((w, i) => {
    const first = i === 0 || SENTENCE_END.test(words[i - 1].w) || starts.has(w.from) ||
      [...starts].some((f) => f > words[i - 1].from && f <= w.from);
    return first ? { ...w, w: capFirst(w.w) } : w;
  });
}

const normPhrase = (s: string) => s.split(/\s+/).map(norm).filter(Boolean);

/** Tone per word index from the plan's highlights: only the words named, first match after the previous one. */
export function tones(words: OutWord[], highlights: Highlight[]): Tone[] {
  const out: Tone[] = words.map(() => null);
  const toks = words.map((w) => norm(w.w));
  for (const h of highlights) {
    const want = normPhrase(h.words);
    if (!want.length) continue;
    const tone: Tone = h.tone === "good" ? (isCostOrLoss(h.words) && !h.good_because ? null : "good") : h.tone === "bad" ? "bad" : null;
    for (let i = 0; i + want.length <= toks.length; i++) {
      if (want.every((t, k) => toks[i + k] === t)) {
        for (let k = 0; k < want.length; k++) out[i + k] = tone;
      }
    }
  }
  return out;
}

export function paginate(said: OutWord[], highlights: Highlight[], o: PageOptions): CaptionPage[] {
  // "front" "-end" from the transcript is one word on screen: "front-end"
  const joined = joinSplitWords(said);
  const words = o.case === "sentence" ? sentenceCase(joined, o.pieceStarts) : joined;
  const tone = tones(words, highlights);
  const index = new Map(words.map((w, i) => [w, i]));
  const pages: CaptionPage[] = [];
  for (const ph of phrases(units(words), o)) {
    for (const p of packPhrase(ph, o)) {
      const ws = p.flat();
      const t = text(ws, o.fixes);
      pages.push({
        from: ws[0].from,
        to: ws[ws.length - 1].to,
        text: t,
        width: estimateWidth(t, o.size, o.weight),
        words: ws.map((w) => ({ text: fixToken(w.w, o.fixes), from: w.from, to: w.to, tone: tone[index.get(w)!] })),
      });
    }
  }
  // a page stays until the next one starts when the gap is short, else a short tail after its last word
  const tail = Math.round(CAPTIONS.tailSec * o.fps);
  for (let i = 0; i < pages.length; i++) {
    const next = pages[i + 1];
    pages[i].to = next && next.from - pages[i].to <= Math.round(0.7 * o.fps) ? next.from : pages[i].to + tail;
    if (next && pages[i].to > next.from) pages[i].to = next.from;
  }
  return pages;
}

export type PageProblem = { page: number; text: string; problem: string };

/** The caption rules, checked on finished pages. */
export function pageProblems(pages: CaptionPage[], o: Pick<PageOptions, "maxWords" | "maxWidth">): PageProblem[] {
  const out: PageProblem[] = [];
  pages.forEach((p, i) => {
    const toks = p.words.map((w) => w.text);
    const n = toks.length;
    const numberGroup = toks.some(isNumberToken);
    if (n > o.maxWords && !numberGroup) out.push({ page: i, text: p.text, problem: `${n} words (max ${o.maxWords})` });
    if (n > o.maxWords + 2) out.push({ page: i, text: p.text, problem: `${n} words even for a number group` });
    if (p.width > o.maxWidth / CAPTIONS.minScale) out.push({ page: i, text: p.text, problem: `too wide (${p.width} px)` });
    const last = toks[n - 1];
    if (n > 1 && GLUE_AFTER.has(norm(last)) && !SENTENCE_END.test(last)) out.push({ page: i, text: p.text, problem: `ends on "${last}"` });
    if (isNumberToken(last) && !SENTENCE_END.test(last) && !/[,;:]$/.test(last)) {
      const next = pages[i + 1]?.words[0]?.text;
      if (next && (isUnit(next) || isCountedWord(next))) out.push({ page: i, text: p.text, problem: `number "${last}" split from its unit "${next}"` });
    }
    if (n === 1 && !numberGroup) {
      const prevEnd = i === 0 || SENTENCE_END.test(pages[i - 1].words[pages[i - 1].words.length - 1].text);
      const selfEnd = SENTENCE_END.test(toks[0]);
      const gapBefore = i > 0 ? p.from - pages[i - 1].to : 99;
      if (!(prevEnd && selfEnd) && gapBefore < 1) out.push({ page: i, text: p.text, problem: "orphan word" });
    }
    const hl = p.words.filter((w) => w.tone);
    if (hl.some((w) => w.tone === "good") && isCostOrLoss(p.words.filter((w) => w.tone === "good").map((w) => w.text).join(" "))) {
      out.push({ page: i, text: p.text, problem: "a cost or loss in the good colour" });
    }
  });
  return out;
}

const ts = (sec: number) => {
  const ms = Math.max(0, Math.round(sec * 1000));
  const h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000), s = Math.floor((ms % 60000) / 1000);
  const pad = (v: number, n = 2) => String(v).padStart(n, "0");
  return `${pad(h)}:${pad(m)}:${pad(s)},${pad(ms % 1000, 3)}`;
};

export function srt(pages: CaptionPage[], fps: number): string {
  return pages.map((p, i) => `${i + 1}\n${ts(p.from / fps)} --> ${ts(p.to / fps)}\n${p.text}\n`).join("\n");
}
