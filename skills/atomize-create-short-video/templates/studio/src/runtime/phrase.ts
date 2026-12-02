/**
 * Finding a spoken phrase in the short's words, for the slot's `at()` and the kit's checks. Pure module: no
 * React, no Remotion, so the toolkit's checks and the render find the same frame.
 */
import type { WordT } from "./types";

/** Lower case, thousands separators dropped ("41,000" is "41000"), punctuation as spaces, a decimal point kept. */
const norm = (s: string) => s.toLowerCase().replace(/(?<=\d),(?=\d{3}(?!\d))/g, "").replace(/[^a-z0-9%$.]+/g, " ").replace(/\s+/g, " ").trim()
  .replace(/(?<=\D)\.|\.(?=\D|$)/g, "");

/**
 * Frame (on the short's timeline) where `phrase` starts, at or after `after`; -1 when it is not said. Words and
 * phrase are compared as one run of tokens, so a word that holds two tokens ("2-in-100") or a number with a
 * comma ("41,000 landing pages") is found; a match starts at a word's start.
 */
export function phraseFrame(words: WordT[], phrase: string, after = 0): number {
  const want = norm(phrase).split(" ").filter(Boolean);
  if (!want.length) return -1;
  const toks: { t: string; i: number }[] = [];
  words.forEach((w, i) => { for (const t of norm(w.w).split(" ").filter(Boolean)) toks.push({ t, i }); });
  for (let k = 0; k + want.length <= toks.length; k++) {
    if (words[toks[k].i].from < after || (k > 0 && toks[k - 1].i === toks[k].i)) continue;
    if (want.every((x, j) => toks[k + j].t === x)) return words[toks[k].i].from;
  }
  return -1;
}
