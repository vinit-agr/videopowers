/**
 * Word and number helpers: normalising tokens, spotting numbers and their units, the numbers a clip says, and
 * whether a phrase is a cost or a loss (never shown in the "good" colour).
 */

export const SENTENCE_END = /[.?!]['")\]]*$/;

export const NUMBER_WORDS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18,
  nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
  half: 0.5, dozen: 12,
};
export const SCALES: Record<string, number> = { hundred: 100, thousand: 1000, k: 1000, million: 1e6, m: 1e6, billion: 1e9, bn: 1e9 };

export const UNIT_WORDS = new Set([
  "%", "percent", "per", "cent", "percentage", "points", "dollars", "dollar", "euros", "euro", "pounds", "pound",
  "cents", "k", "thousand", "million", "billion", "hundred", "hours", "hour", "minutes", "minute", "seconds", "second",
  "days", "day", "weeks", "week", "months", "month", "years", "year", "times", "x", "people", "steps", "step", "ways",
  "things", "degrees", "grams", "kilos", "kg", "miles", "km", "calls", "pages", "users", "customers", "clients",
  "messages", "emails", "leads", "visitors", "sites", "websites", "reports", "questions", "rings", "am", "pm",
]);

/** Words a caption page never ends on (they belong with the next word). */
export const GLUE_AFTER = new Set(["a", "an", "the", "to", "of", "in", "on", "for", "my", "your", "our", "their", "with", "at", "per", "$", "€", "£"]);

/**
 * Words that are never the thing a number counts: articles, prepositions, conjunctions, pronouns, helpers and
 * fillers. Any other word right after a number is what it counts ("5 enquiries", "3 situations") and stays on
 * its page.
 */
export const FUNCTION_WORDS = new Set([
  "a", "an", "the", "and", "or", "but", "nor", "so", "yet", "then", "than", "if", "because", "as", "of", "to", "in",
  "on", "at", "by", "for", "with", "from", "into", "onto", "over", "under", "about", "after", "before", "between",
  "out", "up", "down", "off", "through", "is", "are", "was", "were", "be", "been", "being", "am", "do", "does", "did",
  "have", "has", "had", "will", "would", "can", "could", "should", "may", "might", "must", "shall", "it", "its",
  "it's", "this", "that", "these", "those", "there", "here", "you", "your", "we", "our", "they", "their", "he",
  "she", "his", "her", "i", "me", "my", "them", "us", "him", "who", "what", "which", "when", "where", "why", "how",
  "not", "no", "yes", "just", "only", "also", "too", "very", "really", "more", "less", "most", "least", "all",
  "each", "every", "some", "any", "now", "ago", "again", "still", "even", "ok", "okay", "right", "like", "um", "uh",
  "that's", "there's", "you're", "we're", "they're", "i'm", "per", "via", "vs", "versus", "plus", "minus",
  "around", "across", "within", "without", "during", "until", "since", "against", "among", "toward", "towards",
  "upon", "near", "while", "though", "although", "unless", "whether",
]);

/** A word a number can count: a plain word that is not a function word or another number. */
export function isCountedWord(tok: string): boolean {
  const t = norm(tok);
  return /^[a-z][a-z'-]*$/.test(t) && !FUNCTION_WORDS.has(t) && !GLUE_AFTER.has(t) && !isNumberToken(t);
}

/**
 * Transcripts sometimes split a hyphenated word into two tokens ("front" "-end", "walk" "-ins", or "follow-"
 * "up"). Join them back into one word with the first word's start and the last word's end.
 */
export function joinSplitWords<T extends { w: string; e?: number; to?: number }>(words: T[]): T[] {
  const out: T[] = [];
  for (const w of words) {
    const prev = out[out.length - 1];
    const lead = /^-[A-Za-z0-9]/.test(w.w) && /[A-Za-z0-9]$/.test(prev?.w ?? "");
    const trail = /[A-Za-z0-9]-$/.test(prev?.w ?? "") && /^[A-Za-z0-9]/.test(w.w);
    if (prev && (lead || trail)) {
      const merged = { ...prev, w: prev.w + w.w } as T;
      if (w.e !== undefined) (merged as any).e = w.e;
      if (w.to !== undefined) (merged as any).to = w.to;
      out[out.length - 1] = merged;
    } else out.push(w);
  }
  return out;
}

const LOSS = [
  "cost", "costs", "costing", "costly", "lose", "loses", "losing", "lost", "loss", "losses", "miss", "misses", "missed",
  "missing", "waste", "wasted", "wasting", "fee", "fees", "fine", "fines", "penalty", "debt", "churn", "drop", "drops",
  "dropped", "fail", "fails", "failed", "failure", "risk", "spend", "spent", "spending", "price", "expensive", "burn",
  "leak", "leaks", "leaking", "never", "nobody", "unanswered", "ignored", "late", "wait", "waiting", "bill", "overpay",
];
const LOSS_SET = new Set(LOSS);

export function norm(token: string): string {
  return token.toLowerCase().replace(/[“”"'‘’(),:;!?]/g, "").replace(/\.$/, "").replace(/\.(?=\s|$)/g, "").trim();
}

export function isNumberToken(tok: string): boolean {
  const t = norm(tok);
  return Boolean(t) && (/\d/.test(t) || t in NUMBER_WORDS || (t in SCALES && t.length > 2));
}

export function isUnit(tok: string): boolean {
  const t = norm(tok);
  return UNIT_WORDS.has(t) || t.startsWith("%");
}

/** Numeric values in a text, from digits ("2.3%", "$25,000", "10x", "1 in 5") and number words ("twenty five"). */
const BIG = new Set(["thousand", "million", "billion"]);

export function numbersIn(text: string): number[] {
  const out: number[] = [];
  let cur: number | null = null;
  let total = 0;
  let inRun = false;
  let lastDigit = false;
  const flush = () => {
    if (inRun) out.push(total + (cur ?? 0));
    cur = null;
    total = 0;
    inRun = false;
  };
  for (const raw of text.split(/\s+/).filter(Boolean)) {
    const t = norm(raw);
    // an id or a name with digits ("AB-12", "COVID-19", "mp4", "Q3"): not a number on its own
    if (/^[a-z]+[-_]?\d/.test(t)) {
      flush();
      lastDigit = false;
      continue;
    }
    if (/\d/.test(t)) {
      flush();
      for (const m of t.replace(/[$€£]/g, "").matchAll(/(\d[\d,]*(?:\.\d+)?)(k|m|bn|x)?(?![a-z\d])/gi)) {
        let v = Number(m[1].replace(/,/g, ""));
        if (m[2] && m[2].toLowerCase() !== "x") v *= SCALES[m[2].toLowerCase()] ?? 1;
        if (Number.isFinite(v)) out.push(v);
      }
      lastDigit = true;
      continue;
    }
    const parts = t.split("-");
    if (parts.length && parts.every((p) => p in NUMBER_WORDS || p === "hundred" || BIG.has(p))) {
      if (!inRun && lastDigit && BIG.has(parts[0]) && out.length) {
        out[out.length - 1] *= SCALES[parts[0]];
        continue;
      }
      inRun = true;
      for (const p of parts) {
        if (p in NUMBER_WORDS) cur = (cur ?? 0) + NUMBER_WORDS[p];
        else if (p === "hundred") cur = (cur ?? 1) * 100;
        else {
          total += (cur ?? 1) * SCALES[p];
          cur = null;
        }
      }
      lastDigit = false;
      // punctuation ends the number: "one: half of them" is 1 and 0.5, "one, two" is 1 and 2
      if (/[,:;.!?)\]]["'”)\]]*$/.test(raw)) flush();
      continue;
    }
    if (t === "and" && inRun) continue;
    flush();
    lastDigit = false;
  }
  flush();
  return out;
}

/** Every number said in the clip. A spoken "ten percent" and an on-screen "10%" both give 10. */
export function spokenNumbers(words: { w: string }[]): Set<number> {
  const set = new Set<number>();
  for (const n of numbersIn(words.map((w) => w.w).join(" "))) set.add(round6(n));
  return set;
}

const round6 = (v: number) => Math.round(v * 1e6) / 1e6;

/** Numbers in on-screen text that the clip never says. Percent and plain forms count as the same number. */
export function unsaidNumbers(onScreen: string, said: Set<number>): number[] {
  return numbersIn(onScreen).map(round6).filter((n) => !said.has(n));
}

/** A cost or a loss: currency, or a loss word. These never take the "good" colour. */
export function isCostOrLoss(phrase: string): boolean {
  if (/[$€£]/.test(phrase)) return true;
  const toks = phrase.split(/\s+/).map(norm);
  if (toks.some((t) => /^(dollars?|euros?|pounds?|cents?)$/.test(t))) return true;
  return toks.some((t) => LOSS_SET.has(t));
}

/** Apply the workspace's spelling fixes to a token, keeping its punctuation. */
export function fixToken(tok: string, fixes: Record<string, string>): string {
  if (!fixes || !Object.keys(fixes).length) return tok;
  const m = /^([“"'(]*)(.*?)([.,!?;:)"”']*)$/.exec(tok);
  if (!m) return tok;
  const core = m[2];
  const rep = fixes[core] ?? fixes[core.replace(/'s$/, "")];
  return rep === undefined ? tok : `${m[1]}${rep}${m[3]}`;
}
