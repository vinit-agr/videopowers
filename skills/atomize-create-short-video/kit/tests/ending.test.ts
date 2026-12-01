/**
 * The close: every short ends with a real tail of the speaker's own footage after the last word (never into the
 * next word or sound in the source), the sound fading out over it, the frame easing to the stage colour at the very
 * end, the last caption page clearing before that fade, and the "ending settles" check.
 */
import { describe, expect, it } from "vitest";
import { END } from "../../templates/studio/src/runtime/defaults";
import { endFadeAt, endVolumeAt } from "../../templates/studio/src/runtime/geometry";
import { NEUTRAL, resolveLook } from "../../templates/studio/src/runtime/look";
import { endingResults } from "../checks";
import { buildCutList, CutList, endTail, nextSound, outWords, soundClose } from "../cut";
import { nextWordStart } from "../finder";
import { derive, Plan, propose } from "../plan";
import { keyFrames } from "../sheet";
import { DEFAULT_SETTINGS, Settings } from "../workspace";
import { clipFixture, timedWords, CLASSIC } from "./fixture";

const opt = { maxPause: 0.5, keepPause: 0.3, applySync: true };
const clip = clipFixture();
const lastPiece = clip.pieces[clip.pieces.length - 1];
const lastEnd = lastPiece.end;

describe("the tail after the last word", () => {
  const base = { lastEnd, cutOut: lastPiece.cut_out, want: 1.0, guard: 0.15 };
  it("takes the setting when the source has room", () => {
    const t = endTail({ ...base, nextWord: lastEnd + 3, sound: lastEnd + 2.5 });
    expect(t.tail).toBeCloseTo(1.0, 3);
    expect(t.by).toBe("setting");
  });
  it("stops the guard before the next sound, which wins over an aligner's early word start", () => {
    // the words file starts the next word right at the last word's end (aligners stretch it over the pause)
    const t = endTail({ ...base, nextWord: lastEnd, sound: lastEnd + 0.74 });
    expect(t.endAt).toBeCloseTo(lastEnd + 0.74 - 0.15, 3);
    expect(t.by).toBe("next sound");
    expect(t.next).toBeCloseTo(lastEnd + 0.74, 3);
  });
  it("uses the words file when the sound cannot tell, and never cuts shorter than the finder did", () => {
    const t = endTail({ ...base, nextWord: lastEnd + 0.5, sound: null });
    expect(t.endAt).toBeCloseTo(lastEnd + 0.35, 3);
    expect(t.by).toBe("next word");
    const tight = endTail({ ...base, nextWord: lastEnd + 0.1, sound: null });
    expect(tight.endAt).toBeCloseTo(lastPiece.cut_out, 3);
  });
  it("falls back to the finder's cut-out with no words file and no readable sound", () => {
    const t = endTail({ ...base, nextWord: null, sound: null });
    expect(t.endAt).toBeCloseTo(lastPiece.cut_out, 3);
    expect(t.by).toBe("finder");
  });
  it("runs the full tail when the clip ends the video, but never past the source or the cap", () => {
    expect(endTail({ ...base, nextWord: Infinity, sound: Infinity }).tail).toBeCloseTo(1.0, 3);
    expect(endTail({ ...base, want: 5, nextWord: Infinity, sound: Infinity }).tail).toBeCloseTo(END.tailMaxSec, 3);
    const s = endTail({ ...base, nextWord: Infinity, sound: Infinity, sourceEnd: lastEnd + 0.5 });
    expect(s.by).toBe("source end");
    expect(s.endAt).toBeLessThanOrEqual(lastEnd + 0.5);
  });
});

describe("the next sound after the last word", () => {
  // 10 ms levels from the last word's start: the word (-15 dB), a ragged decay, quiet (-62), then the next word
  const lv = (quietFor: number, ragged = true) => {
    const db: number[] = [];
    for (let i = 0; i < 30; i++) db.push(-15);
    if (ragged) db.push(-30, -40, -50, -46, -49, -48);
    for (let i = 0; i < quietFor; i++) db.push(-62);
    for (let i = 0; i < 20; i++) db.push(-14);
    return { t0: 10, step: 0.01, db };
  };
  it("finds the next word's onset, not the word's own ragged decay", () => {
    const at = nextSound(lv(40), 10, 10.3)!;
    expect(at).toBeCloseTo(10 + (30 + 6 + 40) * 0.01, 3);
  });
  it("is Infinity when the window stays quiet, null when the sound never settles", () => {
    expect(nextSound({ t0: 0, step: 0.01, db: [...Array(30).fill(-15), ...Array(80).fill(-62)] }, 0, 0.3)).toBe(Infinity);
    expect(nextSound({ t0: 0, step: 0.01, db: Array(120).fill(-15) }, 0, 0.3)).toBeNull();
  });
});

describe("the next word from the long video's words", () => {
  it("is the first word after the clip's last, Infinity at the video's end, null with no words file", () => {
    const all = timedWords();
    const extra = [...all, { w: "Next.", s: lastEnd + 0.9, e: lastEnd + 1.2, clip_s: 0, clip_e: 0 }];
    expect(nextWordStart(clip, extra)).toBeCloseTo(lastEnd + 0.9, 3);
    expect(nextWordStart(clip, all)).toBe(Infinity);
    expect(nextWordStart(clip, null)).toBeNull();
  });
});

describe("the cut with its tail", () => {
  const plain = buildCutList(clip, 30, opt);
  const t = endTail({ lastEnd, cutOut: lastPiece.cut_out, want: 1.0, guard: 0.15, nextWord: Infinity, sound: Infinity });
  const list = buildCutList(clip, 30, { ...opt, tail: t });
  it("runs the last span on past the last word with its own shift, adding no span and no join", () => {
    expect(list.spans.length).toBe(plain.spans.length);
    expect(list.joins).toEqual(plain.joins);
    const a = plain.spans[plain.spans.length - 1], b = list.spans[list.spans.length - 1];
    expect(b.shift).toBe(a.shift);
    expect(b.b).toBe(Math.round(t.endAt * 30));
    expect(list.frames).toBe(plain.frames + (b.b - a.b));
  });
  it("records where the last word ends and the tail after it", () => {
    const ws = outWords(clip, list);
    expect(list.end!.word).toBe(ws[ws.length - 1].to);
    expect(list.end!.frames).toBe(list.frames - list.end!.word);
    expect(list.end!.frames / 30).toBeGreaterThanOrEqual(0.95);
    expect(list.end!.by).toBe("setting");
  });
  it("fades the sound over the tail only, never into the last word", () => {
    const c = soundClose(list, 0.5)!;
    expect(c.dur).toBeCloseTo(0.5, 3);
    expect(c.start + c.dur).toBeCloseTo(list.frames / 30, 3);
    const short: CutList = { ...list, end: { ...list.end!, frames: 9 }, frames: list.end!.word + 9 };
    const s = soundClose(short, 0.5)!;
    expect(s.start).toBeCloseTo(list.end!.word / 30, 3);
    expect(soundClose(list, 0)).toBeNull();
  });
});

describe("the close in the plan and on screen", () => {
  const look = resolveLook(NEUTRAL, {}, true);
  const settings: Settings = { ...CLASSIC, end: { ...DEFAULT_SETTINGS.end, mode: "note" } };
  const run = (list: CutList, mode: "note" | "loop" = "note", c = clip) => {
    const plan: Plan = { ...propose(c, settings, look), end: { mode } } as Plan;
    return derive({ clip: c, plan, cut: list, words: outWords(clip, list), look, settings, video: { src: "v.mp4", w: 1280, h: 720 },
      publicPath: (f) => f, fileExists: () => true });
  };
  const long = buildCutList(clip, 30, { ...opt, tail: endTail({ lastEnd, cutOut: lastPiece.cut_out, want: 1, guard: 0.15, nextWord: Infinity, sound: Infinity }) });
  const tight = buildCutList(clip, 30, { ...opt, tail: endTail({ lastEnd, cutOut: lastPiece.cut_out, want: 1, guard: 0.15, nextWord: lastEnd, sound: lastEnd + 0.5 }) });
  it("eases the frame out over the last few frames, after the last word, and not on a loop", () => {
    const d = run(long).data;
    expect(d.end.fade).toBe(Math.round(END.fadeSec * 30));
    expect(endFadeAt(d, d.durationInFrames - d.end.fade! - 1)).toBe(0);
    expect(endFadeAt(d, d.durationInFrames - 1)).toBe(1);
    expect(endVolumeAt(d, d.durationInFrames - 1)).toBe(0);
    expect(run(long, "loop").data.end.fade).toBe(0);
  });
  it("clears the last caption page before the fade, but never before its word ends", () => {
    for (const list of [long, tight]) {
      const d = run(list).data;
      const p = d.pages[d.pages.length - 1];
      expect(p.to).toBeLessThanOrEqual(d.durationInFrames - d.end.fade!);
      expect(p.to).toBeGreaterThanOrEqual(p.words[p.words.length - 1].to);
    }
  });
  it("warns when the reward lands under a second before the end, naming the source's lack of room", () => {
    // the payoff is the last thing said
    const ending = { ...clip, brief: { ...clip.brief, payoff_words: ["takes"] } };
    const w = (list: CutList) => run(list, "note", ending).problems.filter((x) => /the reward/.test(x.what)).map((x) => x.what).join("\n");
    expect(w(long)).toBe("");
    expect(w(tight)).toMatch(/no more room \(the next sound starts at/);
  });
  it("shows the settled frame before the fade on the stills sheet", () => {
    const d = run(long).data;
    const kf = keyFrames(d);
    expect(kf[kf.length - 1].frame).toBe(d.durationInFrames - 1 - d.end.fade!);
  });
  it("'ending settles' passes a faded tail, and notes once per run (no warning) when the source had no room", () => {
    const d = run(long).data;
    const good = endingResults(d, long.end!, { end: -70, body: -20 });
    expect(good.every((r) => r.pass)).toBe(true);
    const dt = run(tight).data;
    const short = endingResults(dt, tight.end!, { end: -70, body: -20 });
    expect(short.every((r) => r.pass)).toBe(true);
    expect(short.some((r) => r.note && /no more room/.test(r.detail))).toBe(true);
    // a tail the settings cut short is the plan's to fix: a warning
    const asked = endingResults(dt, { ...tight.end!, by: "setting" }, { end: -70, body: -20 });
    expect(asked.some((r) => !r.pass && r.level === "warn" && /end.tail_s/.test(r.detail))).toBe(true);
    const loud = endingResults(d, null, { end: -18, body: -20 });
    expect(loud.some((r) => !r.pass && r.level === "error" && /does not fade/.test(r.detail))).toBe(true);
  });
});
