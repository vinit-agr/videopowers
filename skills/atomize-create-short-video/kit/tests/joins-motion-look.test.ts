import { describe, expect, it } from "vitest";
import { JOINS, LIMITS } from "../../templates/studio/src/runtime/defaults";
import { holdAt, moveFrames } from "../../templates/studio/src/runtime/geometry";
import { NEUTRAL, resolveLook } from "../../templates/studio/src/runtime/look";
import { backOut, caret, pop, pulse, rise, spreadFrames, stepBack, sweep, typed, wordRise } from "../../templates/studio/src/runtime/motion";
import { faintInSource, speakerBlackResult, tightTextInSource } from "../checks";
import { blackRuns, buildCutList, CutList, dissolveFrames, joinFades, Levels, planHolds, snapEdges } from "../cut";
import { derive, negatedBefore, numbersInSource, Plan, propose, proposeTone, stalePlan, unsaidNames } from "../plan";
import { finalGate } from "../runstate";
import { exportNames } from "../style";
import { numbersIn } from "../words";
import { outWords } from "../cut";
import { clipFixture, CLASSIC } from "./fixture";

const fps = 30;

/** Levels every 10 ms from 0: the room at -62 dB, sound at -20 dB inside the given [from, to) seconds. */
function levels(sound: [number, number][], dur = 20): Levels {
  const db: number[] = [];
  for (let i = 0; i < dur * 100; i++) {
    const t = i / 100;
    db.push(sound.some(([a, b]) => t >= a && t < b) ? -20 : -62);
  }
  return { t0: 0, step: 0.01, db };
}

/** Two pieces: [1, 3) s and [5, 7) s on the timeline; one join at frame 60 of the short. */
function twoPieces(): CutList {
  return {
    fps, frames: 120, joins: [60], syncApplied: [],
    spans: [
      { a: 30, b: 90, shift: 0, out: 0, before: "start", piece: 1 },
      { a: 150, b: 210, shift: 0, out: 60, before: "piece", piece: 2 },
    ],
    end: { word: 110, frames: 10, wanted: 30, by: "setting", next: null },
  };
}

describe("joins: edges on the measured quiet", () => {
  it("runs an out-edge on through the word's decay until it is quiet, never into the next word", () => {
    // the first piece's last word decays until 3.12 s; the next word in the source starts at 3.4 s
    const lv = levels([[1, 3.12], [3.4, 3.8], [5, 7]]);
    const words = [{ s: 2.5, e: 2.95 }, { s: 3.4, e: 3.8 }, { s: 5.0, e: 5.4 }];
    const { list, edges } = snapEdges(twoPieces(), lv, words);
    expect(list.spans[0].b).toBeGreaterThan(90);
    expect(list.spans[0].b).toBeLessThan(3.4 * fps);
    expect(edges.find((e) => e.side === "out")?.loud).toBe(false);
    // the short's timeline follows: the join moved, the last word moved with its span
    expect(list.joins[0]).toBe(list.spans[1].out);
    expect(list.end!.word).toBe(110 + (list.spans[1].out - 60));
    expect(list.frames).toBe(list.spans.reduce((n, s) => n + s.b - s.a, 0));
  });
  it("starts an in-edge in silence: back to the quiet before an early onset", () => {
    // the aligner put the word at 5.0 s; its sound begins at 4.92 s
    const lv = levels([[1, 3], [4.92, 7]]);
    const { list } = snapEdges(twoPieces(), lv, [{ s: 2.5, e: 2.95 }, { s: 5.0, e: 5.4 }]);
    expect(list.spans[1].a).toBeLessThan(150);
    expect(list.spans[1].a).toBeGreaterThanOrEqual(150 - JOINS.backFrames);
  });
  it("follows the sound, not the aligner: runs past a next word the aligner put too early", () => {
    // the word decays until 3.12 s, but the aligner says the next word starts at 3.02 s (it is said later)
    const lv = levels([[1, 3.12], [5, 7]]);
    const { list } = snapEdges(twoPieces(), lv, [{ s: 2.5, e: 2.9 }, { s: 3.02, e: 3.3 }, { s: 5, e: 5.4 }]);
    expect(list.spans[0].b).toBeGreaterThanOrEqual(Math.ceil(3.12 * fps));
  });
  it("follows the sound, not the aligner: backs up past a word end the aligner put too late", () => {
    // the onset begins at 4.95 s; the aligner says the word before ends at 4.98 s
    const lv = levels([[1, 3], [4.95, 7]]);
    const { list } = snapEdges(twoPieces(), lv, [{ s: 4.5, e: 4.98 }, { s: 5.0, e: 5.4 }]);
    expect(list.spans[1].a).toBeLessThanOrEqual(Math.floor(4.95 * fps));
  });
  it("reports an edge still cut mid-sound when the source has no quiet in reach", () => {
    const lv = levels([[0, 20]]);
    const { edges } = snapEdges(twoPieces(), lv, []);
    expect(edges.some((e) => e.loud)).toBe(true);
  });
  it("keeps a clean cut as it is", () => {
    const lv = levels([[1, 2.8], [5.1, 7]]);
    const { list, edges } = snapEdges(twoPieces(), lv, []);
    expect(list.spans.map((s) => [s.a, s.b])).toEqual([[30, 90], [150, 210]]);
    expect(edges).toEqual([]);
  });
  it("never lets a tightened pause's two sides overlap", () => {
    const clip = clipFixture();
    const cut = buildCutList(clip, fps, { maxPause: 0.5, keepPause: 0.3, applySync: true });
    const { list } = snapEdges(cut, levels([[0, 30]]), clip.words);
    for (let i = 1; i < list.spans.length; i++) {
      if (list.spans[i].before === "pause") expect(list.spans[i].a).toBeGreaterThanOrEqual(list.spans[i - 1].b);
    }
  });
  it("fades longer where the edge is quiet and short where a word sits at the cut", () => {
    const quiet = joinFades(twoPieces(), levels([[1, 2.8], [5.1, 7]]), 0.05);
    expect(quiet).toEqual([{ in: 0.02, out: 0.05 }, { in: 0.05, out: 0.02 }]);
    const tight = joinFades(twoPieces(), levels([[0, 20]]), 0.05);
    expect(tight[0].out).toBe(JOINS.tightFadeSec);
    expect(tight[1].in).toBe(JOINS.tightFadeSec);
  });
});

describe("joins: picture holds", () => {
  it("reads the join setting", () => {
    expect(dissolveFrames("cut")).toBe(0);
    expect(dissolveFrames("dissolve:6")).toBe(6);
    expect(dissolveFrames("dissolve")).toBe(JOINS.dissolveFrames);
    expect(dissolveFrames(undefined)).toBe(JOINS.dissolveFrames);
  });
  it("dissolves at each join with the outgoing frame, and holds a clear frame over short black", () => {
    const luma = Array.from({ length: 120 }, (_, i) => (i >= 40 && i < 52 ? 2 : 90));
    expect(blackRuns(luma)).toEqual([[40, 52]]);
    const { holds, long } = planHolds([20, 41, 90], luma, fps, 4);
    expect(holds).toContainEqual({ from: 40, to: 52, frame: 52, fade: false, why: "black" });
    expect(holds).toContainEqual({ from: 20, to: 24, frame: 19, fade: true, why: "join" });
    expect(holds).toContainEqual({ from: 90, to: 94, frame: 89, fade: true, why: "join" });
    // no dissolve over black frames
    expect(holds.some((h) => h.why === "join" && h.from === 41)).toBe(false);
    expect(long).toEqual([]);
    const longBlack = Array.from({ length: 120 }, (_, i) => (i < 60 ? 1 : 90));
    expect(planHolds([], longBlack, fps, 4).long).toEqual([[0, 60]]);
    expect(planHolds([20], luma, fps, 0).holds.some((h) => h.fade)).toBe(false);
  });
  it("draws the dissolve fading out, and a hard cut during the stack's move", () => {
    const layouts = [{ layout: "speaker" as const, from: 0, to: 90 }, { layout: "stack" as const, from: 90, to: 300 }];
    const holds = [{ from: 40, to: 44, src: "a.jpg", fade: true }, { from: 95, to: 99, src: "b.jpg", fade: true }, { from: 200, to: 210, src: "c.jpg", fade: false }];
    const d = { layouts, fps, holds };
    expect(holdAt(d, 40)!.opacity).toBeCloseTo(0.8);
    expect(holdAt(d, 43)!.opacity).toBeCloseTo(0.2);
    expect(holdAt(d, 44)).toBeNull();
    expect(95 < 90 + moveFrames(fps)).toBe(true);
    expect(holdAt(d, 96)).toBeNull();
    expect(holdAt(d, 205)).toEqual({ src: "c.jpg", opacity: 1 });
  });
  it("fails the speaker's black frames no hold covers", () => {
    expect(speakerBlackResult([[40, 52]], [{ from: 40, to: 52, fade: false }], fps).pass).toBe(true);
    expect(speakerBlackResult([[40, 52]], [], fps).pass).toBe(false);
  });
});

describe("playful motion helpers", () => {
  it("pop overshoots and settles at 1", () => {
    let peak = 0;
    for (let f = 0; f <= 20; f++) peak = Math.max(peak, pop(f, 3).scale);
    expect(peak).toBeGreaterThan(1.05);
    expect(pop(40, 3).scale).toBeCloseTo(1);
    expect(pop(-10, 3).opacity).toBe(0);
    expect(backOut(1)).toBeCloseTo(1);
  });
  it("rise and word rise land on their word and then rest", () => {
    expect(rise(100, 10)).toEqual({ y: 0, scale: 1, opacity: 1 });
    expect(wordRise(0, 10, 100).blur).toBe(8);
    expect(wordRise(30, 10, 100)).toEqual({ y: 0, blur: 0, opacity: 1 });
  });
  it("spreads words over the spoken frames, types text and blinks a caret", () => {
    expect(spreadFrames(3, [10, 20, 30])).toEqual([10, 20, 30]);
    expect(spreadFrames(3, [10, 30])).toEqual([10, 20, 30]);
    expect(spreadFrames(2, [], 5)).toEqual([5, 10]);
    expect(typed("hello", 15, 10, 20)).toBe("hel");
    expect(typed("hello", 50, 10, 20)).toBe("hello");
    expect(caret(0)).toBe(true);
    expect(caret(15)).toBe(false);
  });
  it("sweeps once, pulses gently only after landing, and steps back by blur", () => {
    expect(sweep(0, 10)).toBeNull();
    expect(sweep(19, 10)).not.toBeNull();
    expect(sweep(40, 10)).toBeNull();
    expect(pulse(10, 10)).toBe(1);
    for (let f = 0; f < 200; f++) expect(Math.abs(pulse(f, 0) - 1)).toBeLessThanOrEqual(0.025 + 1e-9);
    const s = stepBack(100, 10);
    expect(s.blur).toBeCloseTo(6);
    expect(s.opacity).toBeCloseTo(0.3);
    expect(stepBack(100, 10, true).opacity).toBeCloseTo(0);
  });
});

describe("the style package", () => {
  it("takes a CSS backdrop drawn over the whole stage, the flat stage colour kept", () => {
    const l = resolveLook(NEUTRAL, { backdrop: { css: "radial-gradient(#334, #112)" } });
    expect(l.backdropCss).toBe("radial-gradient(#334, #112)");
    expect(l.stage).toBe(NEUTRAL.stage);
    expect(resolveLook(NEUTRAL, { backdrop: "grid" }).backdropCss).toBeNull();
  });
  it("lists every export of tokens.ts and parts.tsx", () => {
    expect(exportNames("export const A = 1;\nexport function icon(n) {}\nexport let B;\nexport { C, D as E };\nexport const TOKENS = {}")).toEqual(["A", "icon", "B", "TOKENS", "C", "E"]);
  });
});

describe("source checks for boxed text and waiting shapes", () => {
  it("flags text in a filled box with no padding, and passes padded text", () => {
    expect(tightTextInSource(`<div style={{ background: look.panel, fontSize: sizes.label }}>x</div>`).length).toBe(1);
    expect(tightTextInSource(`<div style={{ background: look.panel, fontSize: 40, padding: 8 }}>x</div>`).length).toBe(1);
    expect(tightTextInSource(`<div style={{ background: look.panel, fontSize: 40, padding: "16px 28px" }}>x</div>`).length).toBe(0);
    expect(tightTextInSource(`<div style={{ fontSize: 40 }}>x</div>`).length).toBe(0);
  });
  it("flags a waiting shape too faint to see, not a fade by an expression", () => {
    expect(faintInSource(`<div style={{ background: look.muted, opacity: 0.15 }} />`)).toEqual(["opacity 0.15"]);
    expect(faintInSource(`<div style={{ background: look.muted, opacity: 0.2 * enter(0) }} />`)).toEqual(["opacity 0.2"]);
    expect(faintInSource(`<div style={{ opacity: 0.4 * p }} />`)).toEqual([]);
    expect(faintInSource(`<div style={{ opacity: 1 - p }} />`)).toEqual([]);
    expect(LIMITS.minWaitOpacity).toBeGreaterThanOrEqual(0.3);
  });
});

describe("numbers that are code or ids, not text", () => {
  it("skips CSS filters, clip paths, icon and file names", () => {
    const src = `<div style={{ filter: "brightness(0) invert(1)", clipPath: "polygon(0 0, 100% 0, 58% 50%)" }}><Icon name="profile2-user" size={80} />{ICON("calendar2")}<span>3 days</span></div>`;
    expect(numbersInSource(src).map((x) => x.text)).toEqual(["3 days"]);
  });
  it("reads ids as no number and never joins number words across punctuation", () => {
    expect(numbersIn("[link to the full AB-14 video]")).toEqual([]);
    expect(numbersIn("not the only one: half of the chats")).toEqual([1, 0.5]);
    expect(numbersIn("one, two, three")).toEqual([1, 2, 3]);
    expect(numbersIn("twenty five percent")).toEqual([25]);
    expect(numbersIn("10x faster")).toEqual([10]);
  });
});

describe("hook titles and tones", () => {
  const clip = clipFixture();
  const look = resolveLook(NEUTRAL, null, true);
  const cut = buildCutList(clip, fps, { maxPause: 0.5, keepPause: 0.3, applySync: true });
  const words = outWords(clip, cut);
  const run = (hook: Plan["hook"], audience: string[] = []) => derive({
    clip, plan: { ...propose(clip, CLASSIC, look), hook }, cut, words, look,
    settings: { ...CLASSIC, hook: { ...CLASSIC.hook, audience_words: audience } },
    video: { src: "v.mp4", w: 1280, h: 720 }, publicPath: (f) => f, fileExists: () => true,
  }).problems.map((p) => `${p.level}: ${p.what}`).join("\n");
  it("lets the title be the short's own headline: plain words and audience words pass, unsaid names and numbers do not", () => {
    expect(run({ text: "Why missed rides cost cyclists races", accent: "" }, ["cyclists"])).not.toMatch(/hook: names/);
    expect(run({ text: "Why Acme cooks skip salt", accent: "" })).toMatch(/hook: names the clip never says: Acme/);
    expect(run({ text: "Why Acme cooks skip salt", accent: "" }, ["Acme"])).not.toMatch(/hook: names/);
    expect(run({ text: "Cooks salt only 3 in 10 dishes", accent: "" })).toMatch(/error: hook: the number 3/);
    expect(unsaidNames("Pain-free: Why NASA calls", new Set(), new Set())).toEqual(["NASA"]);
  });
  it("lights only a short good part of the title", () => {
    expect(run({ text: "Keep every guest", accent: "Keep every guest" })).toMatch(/lights most of the title/);
    expect(run({ text: "Taste fast and keep every guest", accent: "every guest" })).not.toMatch(/lights most/);
    expect(propose({ ...clip, hook_title: "every guest" }, CLASSIC, look).hook.accent).toBe("");
  });
  it("never proposes the good colour for a negated phrase, and a label's tone comes from its own words", () => {
    const ws = "You are not set up to win here.".split(" ").map((w) => ({ w }));
    expect(negatedBefore(ws, "set up to win")).toBe(true);
    expect(proposeTone("set up to win", "You are not set up to win here.", true, true, true, true)).toBe("bad");
    expect(proposeTone("set up to win", "You are not set up to win here.", true, false, false, true)).toBe("plain");
    // another word of the sentence being bad news does not make a plain label bad
    expect(proposeTone("7 points", "There is no shortcut: here are 7 points.", false, true, true)).toBe("plain");
  });
});

describe("a plan after a stage 1 change", () => {
  it("names the anchors no longer said and the first moment to re-anchor", () => {
    const clip = clipFixture();
    const look = resolveLook(NEUTRAL, null, true);
    const prop = propose(clip, CLASSIC, look);
    const old: Plan = { ...prop, moments: [{ ...prop.moments[0], from: "words nobody says" }] };
    const lines = stalePlan(old, clip.words, prop);
    expect(lines.some((l) => /from "words nobody says" is no longer said/.test(l))).toBe(true);
    expect(lines.some((l) => /first moment/.test(l))).toBe(true);
    expect(stalePlan(prop, clip.words, prop)).toEqual([]);
  });
});

describe("final after a user-approved fix", () => {
  it("accepts a user fix whose checks pass, and says exactly why it refuses", () => {
    expect(finalGate({ draft: 4, review: { verdict: "pass", version: 3 }, userFix: "smoother joins", checks: { pass: true } }).by).toBe("user-fix");
    expect(finalGate({ draft: 4, review: { verdict: "pass", version: 4 }, userFix: null, checks: null }).by).toBe("review");
    expect(finalGate({ draft: 4, review: null, userFix: "x", checks: null }).why).toMatch(/never finished/);
    expect(finalGate({ draft: 4, review: null, userFix: "x", checks: { pass: false } }).why).toMatch(/checks fail/);
    expect(finalGate({ draft: 4, review: { verdict: "pass", version: 3 }, userFix: null, checks: { pass: true } }).why).toMatch(/older than the newest draft.*user-fix/);
  });
});
