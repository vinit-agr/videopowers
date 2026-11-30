import { describe, expect, it } from "vitest";
import { pageProblems, paginate, sentenceCase, srt, titleLines, tones, units } from "../captions";
import type { OutWord } from "../cut";

function words(text: string, gapAfter: Record<number, number> = {}): OutWord[] {
  let t = 0;
  return text.split(" ").map((w, i) => {
    const s = t, e = t + 0.3;
    t = e + 0.05 + (gapAfter[i] ?? 0);
    return { w, s, e, from: Math.round(s * 30), to: Math.round(e * 30) };
  });
}

const opt = { maxWords: 4, maxChars: 26, breakGap: 0.35, size: 62, weight: 800, maxWidth: 860, fps: 30, fixes: {} };

describe("caption pages", () => {
  it("hold at most 4 words and break at sentence ends", () => {
    const p = paginate(words("We answered every single call that came in today. Then we stopped."), [], opt);
    for (const page of p) expect(page.words.length).toBeLessThanOrEqual(4);
    expect(p.some((x) => x.text.endsWith("today."))).toBe(true);
    expect(p.find((x) => x.text.includes("Then"))!.words[0].text).toBe("Then");
  });
  it("never split a number from its unit, or a ratio", () => {
    for (const text of ["It costs them about 300 dollars a week", "Reply within the first 5 minutes or lose them", "Only 2 in 10 calls get answered at all"]) {
      const p = paginate(words(text), [], opt);
      const joined = p.map((x) => x.text);
      expect(joined.some((x) => /300 dollars|5 minutes|2 in 10/.test(x))).toBe(true);
      expect(pageProblems(p, opt).filter((x) => /split/.test(x.problem))).toEqual([]);
    }
  });
  it("never end a page on a glue word and leave no orphan words", () => {
    const p = paginate(words("Send the form to the team in the morning and wait"), [], opt);
    for (const page of p) expect(["the", "to", "a", "in"]).not.toContain(page.words[page.words.length - 1].text);
    const p2 = paginate(words("This is how most teams lose a lead"), [], opt);
    expect(p2.every((x) => x.words.length >= 2)).toBe(true);
  });
  it("respect the character limit", () => {
    const p = paginate(words("Unquestionably extraordinary implementations everywhere"), [], { ...opt, maxChars: 22 });
    // a page may run about 30 % long (shrunk by the runtime) only to keep a word from standing alone
    for (const page of p) expect(page.text.length <= Math.round(22 * 1.3) || page.words.length === 1).toBe(true);
  });
  it("keep a pause as a page break", () => {
    const p = paginate(words("First part here now second part here", { 3: 0.6 }), [], opt);
    expect(p[0].text).toBe("First part here now");
  });
  it("group 1 in 5 as one unit", () => {
    expect(units(words("about 1 in 5 people")).map((u) => u.map((w) => w.w).join(" "))).toContain("1 in 5 people");
  });
});

describe("highlight policy", () => {
  it("colours only the named words", () => {
    const ws = words("Answer within 5 minutes and keep every lead");
    const t = tones(ws, [{ words: "every lead", tone: "good" }]);
    expect(t.filter(Boolean).length).toBe(2);
    expect(t[6]).toBe("good");
  });
  it("never puts a cost or a loss in the good colour", () => {
    const ws = words("That costs 300 dollars a week");
    const t = tones(ws, [{ words: "300 dollars", tone: "good" }, { words: "costs", tone: "good" }]);
    expect(t.every((x) => x !== "good")).toBe(true);
    expect(tones(ws, [{ words: "300 dollars", tone: "bad" }]).filter((x) => x === "bad").length).toBe(2);
  });
  it("flags a good-coloured loss on finished pages", () => {
    const p = paginate(words("we missed calls"), [], opt);
    p[0].words.forEach((w) => (w.tone = "good"));
    expect(pageProblems(p, opt).some((x) => /cost or loss/.test(x.problem))).toBe(true);
  });
});

describe("SRT", () => {
  it("numbers the pages with timecodes", () => {
    const s = srt(paginate(words("One two three four five six"), [], opt), 30);
    expect(s.startsWith("1\n00:00:00,000 --> ")).toBe(true);
    expect(s).toMatch(/\n2\n00:00:0\d,\d{3} --> /);
  });
});

describe("hook lines", () => {
  it("stay on one line when they fit, else balance two lines without splitting a number group", () => {
    expect(titleLines("Short hook", 62, 900)).toEqual(["Short hook"]);
    const l = titleLines("Most teams answer only 2 in 10 calls", 62, 640);
    expect(l.length).toBe(2);
    expect(l.some((x) => x.includes("2 in 10 calls"))).toBe(true);
    expect(l[0].endsWith(" the")).toBe(false);
  });
});

describe("caption pages never need a forced apply", () => {
  const glueEnds = (p: ReturnType<typeof paginate>) => pageProblems(p, opt).filter((x) => /ends on/.test(x.problem));
  it("re-pack a phrase when the glue word cannot simply move (narrow pages)", () => {
    const lines = [
      "Take last month and count the number of website visitors you had",
      "The sales team booked only about 38% of new callers in that month",
      "They all ring at the same time and all at the front desk",
      "Talk to your partners and your front desk about how many calls they miss",
    ];
    for (const text of lines) {
      for (const maxChars of [18, 20, 22, 24, 26]) {
        for (const maxWords of [3, 4]) {
          const o = { ...opt, maxChars, maxWords };
          const p = paginate(words(text), [], o);
          expect(glueEnds(p), `${maxChars}/${maxWords}: ${p.map((x) => x.text).join(" / ")}`).toEqual([]);
          expect(p.map((x) => x.text).join(" ")).toBe(text);
          expect(pageProblems(p, o).filter((x) => !/orphan/.test(x.problem))).toEqual([]);
        }
      }
    }
  });
  it("keep a glue word with what follows even across a pause", () => {
    const p = paginate(words("We booked about 38% of the callers", { 4: 0.6 }), [], opt);
    expect(glueEnds(p)).toEqual([]);
  });
});

describe("caption case", () => {
  it("as said by default, sentence case when the settings ask", () => {
    const ws = words("nobody visits the page. then it stops");
    expect(paginate(ws, [], opt)[0].text.startsWith("nobody")).toBe(true);
    const p = paginate(ws, [], { ...opt, case: "sentence" });
    expect(p[0].text.startsWith("Nobody")).toBe(true);
    expect(p.some((x) => x.text.startsWith("Then"))).toBe(true);
  });
  it("capitalises a piece that starts mid-sentence", () => {
    const ws = words("we answer calls and the average rate drops");
    const out = sentenceCase(ws, [ws[4].from]);
    expect(out.map((w) => w.w).join(" ")).toBe("We answer calls and The average rate drops");
  });
});
