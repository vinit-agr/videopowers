/**
 * Runs and the stack: the stills OK on record, rebuild series, the background log kept, cuts made from other
 * files, a strip over a b-roll clip, at() with a comma number, the good-colour sentence, framing_at, the stack as
 * the default, faces a little low in the footage for the stack, sentence-final orphans, a long hook.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CAPTIONS, PACE, STACK } from "../../templates/studio/src/runtime/defaults";
import { faceBox, stackPlacement } from "../../templates/studio/src/runtime/geometry";
import { NEUTRAL, resolveLook } from "../../templates/studio/src/runtime/look";
import { phraseFrame } from "../../templates/studio/src/runtime/phrase";
import { pageProblems, paginate } from "../captions";
import { phraseResult, unsaidPhrases } from "../checks";
import { buildCutList, outWords, OutWord } from "../cut";
import { derive, framingSteps, Plan, propose, sentenceAround } from "../plan";
import { approvalProblem, approveStills, cutSourceChange, draftLimit, nextSeries, reviewsSince, rotateLog, roundsUsed, stripFilter, stripPlan } from "../runstate";
import { keyFrames } from "../sheet";
import { DEFAULT_SETTINGS, loadSettings, Settings } from "../workspace";
import { clipFixture, CLASSIC } from "./fixture";
import { SKILL } from "../util";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "mk-r6-"));
const touch = (f: string, t: number) => { fs.writeFileSync(f, "x"); fs.utimesSync(f, t, t); };

describe("the stills OK on record (stills --approved)", () => {
  it("records the newest sheet and warns when a newer one or a rewrite follows", () => {
    const d = tmp();
    expect(approvalProblem(d, null)).toMatch(/no stills sheet/);
    touch(path.join(d, "sheet-v1.jpg"), 1000);
    touch(path.join(d, "sheet-v2.jpg"), 2000);
    expect(approvalProblem(d, null)).toMatch(/never approved/);
    const ok = approveStills(d, "user", "2026-01-01");
    expect(ok.sheet).toBe("sheet-v2.jpg");
    expect(approvalProblem(d, ok)).toBeNull();
    touch(path.join(d, "sheet-broll-framing.jpg"), 3000);
    expect(approvalProblem(d, ok)).toMatch(/sheet-broll-framing.jpg is newer than the approved sheet-v2.jpg/);
    const again = approveStills(d, "user", "2026-01-02", "broll-framing");
    expect(approvalProblem(d, again)).toBeNull();
    touch(path.join(d, "sheet-broll-framing.jpg"), 4000);
    expect(approvalProblem(d, again)).toMatch(/written again/);
    expect(() => approveStills(d, "user", "2026-01-02", "v9")).toThrow(/no .*sheet-v9.jpg/);
  });
});

describe("a rebuild starts a new series (plan --fresh after drafts)", () => {
  it("gets its own fix rounds and only its own reviews", () => {
    expect(nextSeries(null, 0, "d")).toBeNull();
    const s2 = nextSeries(null, 3, "d")!;
    expect(s2).toEqual({ n: 2, base: 3, date: "d" });
    expect(nextSeries(s2, 3, "e")).toBe(s2);
    expect(nextSeries(s2, 5, "e")).toEqual({ n: 3, base: 5, date: "e" });
    // the same sheet approved again (older than the newest draft): no new series, the rounds still count
    expect(nextSeries(s2, 5, "e", false)).toBe(s2);
    expect(nextSeries(null, 3, "d", false)).toBeNull();
    // first build: v1 + 2 fix rounds; the rebuild after v3: v4 + 2 fix rounds, plus a user fix made in it
    expect(draftLimit(0, 2, [])).toBe(3);
    expect(draftLimit(3, 2, [])).toBe(6);
    expect(draftLimit(3, 2, [3, 7])).toBe(7);
    expect(roundsUsed(4, 3)).toBe(0);
    expect(roundsUsed(6, 3)).toBe(2);
    expect(reviewsSince(["review-v1.json", "review-v10.json", "review-v4.json", "plan.json", "review-v3.json"], 3)).toEqual(["review-v4.json", "review-v10.json"]);
  });
});

describe("the background draft log", () => {
  it("is kept under a dated name before a new run writes it", () => {
    const d = tmp();
    const log = path.join(d, "draft-run.log");
    expect(rotateLog(log)).toBeNull();
    fs.writeFileSync(log, "draft run finished\n");
    const kept = rotateLog(log)!;
    expect(path.basename(kept)).toMatch(/^draft-run-\d{4}-\d\d-\d\dT\d\d-\d\d-\d\dZ\.log$/);
    expect(fs.readFileSync(kept, "utf8")).toContain("finished");
    expect(fs.existsSync(log)).toBe(false);
    fs.writeFileSync(log, "second\n");
    fs.utimesSync(log, fs.statSync(kept).atime, fs.statSync(kept).mtime);
    expect(rotateLog(log)).not.toBe(kept);
  });
});

describe("start says when a cut was made from other files", () => {
  it("names a changed sound or picture source, and nothing when they match", () => {
    expect(cutSourceChange({ picture: "/v/clean.mp4", audio: "/v/clean.mp4" }, { picture: "/v/clean.mp4", audio: "/v/clean.mp4" })).toEqual([]);
    const c = cutSourceChange({ picture: "/v/master.mp4", audio: "/v/proxy.mp4" }, { picture: "/v/master.mp4", audio: "/v/long.mp4" });
    expect(c).toHaveLength(1);
    expect(c[0]).toMatch(/sound was cut from \/v\/proxy.mp4; a new cut takes it from \/v\/long.mp4/);
  });
});

describe("b-roll framing over the whole shot", () => {
  it("plans a strip of frames over the clip, at least a second apart and at most 8", () => {
    expect(stripPlan(6.5)).toEqual({ step: 1, times: [0, 1, 2, 3, 4, 5, 6], cols: 4, rows: 2 });
    const long = stripPlan(30);
    expect(long.times.length).toBeLessThanOrEqual(8);
    expect(long.step).toBe(4);
    expect(stripPlan(0.5).times).toEqual([0]);
    expect(stripFilter(stripPlan(6.5))).toMatch(/drawgrid=w=iw\/10.*tile=4x2/);
  });
  it("shows a b-roll shot's start, middle and end on the stills sheet", () => {
    const d = {
      fps: 30, durationInFrames: 600,
      moments: [{ id: "b1", layout: "broll" as const, from: 150, open: 138, to: 260, idea: "", builds: {}, text: [], named: [], media: { src: "x", trimBefore: 0, credit: "c" } }],
      layouts: [{ layout: "speaker" as const, from: 0, to: 138 }, { layout: "broll" as const, from: 138, to: 260, moment: "b1" }, { layout: "speaker" as const, from: 260, to: 600 }],
      framing: [], end: { mode: "loop" as const, from: 600, line: "", sub: "" },
    };
    const labels = keyFrames(d).map((k) => k.label);
    for (const l of ["b1 b-roll", "b1 b-roll middle", "b1 b-roll end"]) expect(labels).toContain(l);
  });
  it("samples a build after its count has landed (countUp ends on the word's first frame)", () => {
    const d = {
      fps: 30, durationInFrames: 600,
      moments: [{ id: "g1", layout: "card" as const, from: 100, open: 88, to: 300, idea: "", builds: { "5%": 200 }, text: [], named: [], media: null }],
      layouts: [{ layout: "speaker" as const, from: 0, to: 88 }, { layout: "card" as const, from: 88, to: 300, moment: "g1" }, { layout: "speaker" as const, from: 300, to: 600 }],
      framing: [], end: { mode: "loop" as const, from: 600, line: "", sub: "" },
    };
    const k = keyFrames(d).find((x) => x.label === "g1 5%")!;
    expect(k.frame).toBeGreaterThan(200);
  });
});

const W = (text: string): { w: string; from: number; to: number }[] => text.split(" ").map((w, i) => ({ w, from: i * 10, to: i * 10 + 8 }));

describe("at() finds every said phrase, and the checks list the ones it cannot", () => {
  const words = W("We wrote 41,000 landing pages and 2-in-100 converted.");
  it("finds a number with a comma, a phrase written without it, and a word holding two tokens", () => {
    expect(phraseFrame(words, "41,000 landing pages")).toBe(20);
    expect(phraseFrame(words, "41000 landing")).toBe(20);
    expect(phraseFrame(words, "2 in 100")).toBe(60);
    expect(phraseFrame(words, "landing pages")).toBe(30);
    expect(phraseFrame(words, "in 100")).toBe(-1);
    expect(phraseFrame(words, "42,000")).toBe(-1);
  });
  it("warns about at, enter, landOn and countUp phrases that are neither said nor a build key", () => {
    const d = { words, moments: [{ builds: { "the target": 5 } }] } as any;
    const src = `const a = at("41,000 landing pages"); const b = enter("the target"); const c = landOn('forty thousand');
      const e = countUp(41000, "41,000 pages"); const f = enter(\`\${x} pages\`);`;
    expect(unsaidPhrases(src, d)).toEqual(["forty thousand", "41,000 pages"]);
    const r = phraseResult(src, d, true);
    expect(r.pass).toBe(false);
    expect(r.level).toBe("warn");
    expect(phraseResult('at("landing pages")', d, true).pass).toBe(true);
  });
});

describe("the good colour reads the label's own sentence", () => {
  const ws = W("Keep the routes that are working well. Do not change what is not broken.");
  it("takes the sentence that says most of a label that is not said word for word", () => {
    expect(sentenceAround(ws, "Working fine", 0)).toBe("Keep the routes that are working well.");
    expect(sentenceAround(ws, "Not broken", 0)).toBe("Do not change what is not broken.");
    expect(sentenceAround(ws, "Something else", 0)).toBe("Keep the routes that are working well.");
    expect(sentenceAround(ws, "working well", 0)).toBe("Keep the routes that are working well.");
  });
});

describe("framing_at: framing steps the plan asks for", () => {
  it("adds the steps, alternating in time order, and leaves the automatic ones alone without it", () => {
    const fps = 30;
    const segs = [{ layout: "speaker" as const, from: 0, to: 900 }];
    const auto = framingSteps([0, 900], [150, 300, 450, 600, 750], segs, 900, fps, 1.06, false);
    expect(framingSteps([0, 900], [150, 300, 450, 600, 750], segs, 900, fps, 1.06, false, [])).toEqual(auto);
    const forced = framingSteps([0, 900], [150, 300, 450, 600, 750], segs, 900, fps, 1.06, false, [200]);
    expect(forced.map((s) => s.at)).toContain(200);
    expect(forced.map((s) => s.zoom)).toEqual(forced.map((_, i) => (i % 2 ? 1 : 1.06)));
  });
  const look = resolveLook(NEUTRAL, null, true);
  const clip = clipFixture();
  const cut = buildCutList(clip, 30, { maxPause: 0.5, keepPause: 0.3, applySync: true });
  const words = outWords(clip, cut);
  const run = (p: Plan, settings: Settings = CLASSIC) => derive({ clip, plan: p, cut, words, look, settings, video: { src: "s.mp4", w: 1920, h: 1080 },
    publicPath: (f) => f, fileExists: () => true, mediaInfo: () => null });
  it("lands on a said phrase in a speaker stretch, and fails one never said", () => {
    const p = { ...propose(clip, CLASSIC, look, { mode: "loop" }), moments: [], framing: "none" as const, framing_at: ["That costs"] };
    const { data, problems } = run(p);
    const k = words.findIndex((w) => w.w === "That");
    // the step the plan asks for, and (a loop ending) one back to the first framing
    expect(data.framing[0]).toEqual({ at: words[k].from, zoom: 1.06 });
    expect(data.framing[data.framing.length - 1].zoom).toBe(1);
    expect(problems.some((x) => /framing_at/.test(x.what))).toBe(false);
    const bad = run({ ...p, framing_at: ["never said here"] });
    expect(bad.problems.some((x) => x.level === "error" && /framing_at: "never said here" is not said/.test(x.what))).toBe(true);
  });

  it("proposes the stack by default, and apply warns when a plan differs", () => {
    const settings: Settings = DEFAULT_SETTINGS;
    const p = propose(clip, settings, look);
    expect(p.end.mode).toBe("note");
    expect(p.structure).toBe("stack");
    expect(p.reward).toBe("graphics");
    expect(p.motion).toBe("playful");
    expect(p.moments.every((m) => m.layout === "stack")).toBe(true);
    const classic = propose(clip, CLASSIC, look);
    expect(classic.structure).toBeUndefined();
    expect(run(classic, settings).problems.some((x) => /settings ask for the stack/.test(x.what))).toBe(true);
    // a face the stack cannot frame: classic is right, so no warning
    const low = { ...clip, face: { ...(clip.face ?? { x: 0.5 }), y: 0.6 } } as typeof clip;
    const lowRun = derive({ clip: low, plan: classic, cut, words, look, settings, video: { src: "s.mp4", w: 1920, h: 1080 },
      publicPath: (f) => f, fileExists: () => true, mediaInfo: () => null });
    expect(lowRun.problems.some((x) => /settings ask for the stack/.test(x.what))).toBe(false);
  });
});

describe("the stack frames a face a little low in the footage", () => {
  it("fits faces up to about 0.46 of the frame with a smaller top pad, the face 1 px above the caption band", () => {
    for (const y of [0.427, 0.439, 0.444, 0.447]) {
      const src = { w: 3840, h: 2160 }, face = { x: 0.49, y };
      const p = stackPlacement(src, face);
      expect(p.fits, String(y)).toBe(true);
      expect(p.pad).toBeGreaterThanOrEqual(STACK.minFacePad);
      const fb = faceBox(p, src, face);
      expect(fb.y).toBeGreaterThanOrEqual(STACK.top + p.pad - 0.5);
      expect(fb.y + fb.h).toBeLessThanOrEqual(CAPTIONS.band.top - STACK.captionPad + 0.5);
    }
    expect(stackPlacement({ w: 3840, h: 2160 }, { x: 0.5, y: 0.427 }).pad).toBe(STACK.facePad);
    expect(stackPlacement({ w: 3840, h: 2160 }, { x: 0.5, y: 0.5 }).fits).toBe(false);
  });
});

describe("captions and pace the plan cannot change", () => {
  const ws = (text: string, gapAfter: Record<number, number>): OutWord[] => {
    let t = 0;
    return text.split(" ").map((w, i) => {
      const s = t, e = t + 0.3;
      t = e + 0.05 + (gapAfter[i] ?? 0);
      return { w, s, e, from: Math.round(s * 30), to: Math.round(e * 30) };
    });
  };
  const opt = { maxWords: 4, maxChars: 26, breakGap: 0.35, size: 62, weight: 800, maxWidth: 860, fps: 30, fixes: {} };
  it("keep a sentence's last word on its page after a short pause (no orphan)", () => {
    const pages = paginate(ws("It brings you more inquiries. Then it grows.", { 3: 0.5 }), [], opt);
    expect(pages.some((p) => p.text === "inquiries.")).toBe(false);
    expect(pageProblems(pages, opt).filter((x) => x.problem === "orphan word")).toEqual([]);
  });
  it("let the opening run to PACE.hookGapSec while the hook title is up", () => {
    expect(PACE.hookGapSec).toBeGreaterThan(PACE.maxGapSec);
  });
});

describe("one settings template for both skills", () => {
  it("loads the finder's template with the maker's keys", () => {
    const f = path.join(SKILL, "..", "atomize-extract-short-video", "templates", "shorts-settings.json");
    const s = loadSettings({ root: null, settings: f });
    expect(s.maker.structure).toBe("stack");
    expect(s.maker.motion).toBe("playful");
    expect(s.end.mode).toBe("note");
    expect(s.end.note).toBeTruthy();
    expect(s.captions.case).toBe("as-said");
    const mine = JSON.parse(fs.readFileSync(path.join(SKILL, "templates", "shorts-settings.json"), "utf8"));
    expect(mine.maker.structure).toBe("stack");
    expect(mine.end.line).toBe("");
    expect(mine.captions.keep_number_with_unit).toBeUndefined();
  });
});
