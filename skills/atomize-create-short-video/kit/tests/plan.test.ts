import { describe, expect, it } from "vitest";
import { NEUTRAL, resolveLook } from "../../templates/studio/src/runtime/look";
import { buildCutList, outWords } from "../cut";
import { ACCEPTABLE, derive, findPhrase, layoutTimeline, numberTexts, numbersInSource, Plan, propose, proposeTone } from "../plan";
import { LAYOUT } from "../../templates/studio/src/runtime/defaults";
import { DEFAULT_SETTINGS, Settings } from "../workspace";
import { clipFixture, CLASSIC } from "./fixture";

// keywords captions: these tests hold the highlight rules (karaoke, the default, draws no highlights: craft-rules.test.ts)
const look = resolveLook(NEUTRAL, { captions: { mode: "keywords" } }, true);
const clip = clipFixture();
const cut = buildCutList(clip, 30, { maxPause: 0.5, keepPause: 0.3, applySync: true });
const words = outWords(clip, cut);
const settings: Settings = { ...CLASSIC, end: { mode: "loop", line: "", sub: "", dur: 0 } };

function run(plan: Plan, s: Settings = settings) {
  return derive({ clip, plan, cut, words, look, settings: s, video: { src: "shorts/C01/speaker.mp4", w: 1280, h: 720 },
    publicPath: (f) => f, fileExists: () => true });
}
const base = (): Plan => ({
  ...propose(clip, settings, look),
  moments: [{ id: "g1", layout: "card", from: "Answer every call", to: "5 minutes", builds: ["5 minutes"], text: ["5 minutes"], idea: "a timer" }],
});
const errors = (p: Plan, s?: Settings) => run(p, s).problems.filter((x) => x.level === "error").map((x) => x.what).join("\n");

describe("proposal", () => {
  it("starts from the brief: hook, payoff highlight, one moment, a loop", () => {
    const p = propose(clip, settings, look);
    expect(p.hook.text).toBe(clip.hook_title);
    expect(p.highlights.find((h) => h.words === "every lead")?.tone).toBe("good");
    expect(p.highlights.find((h) => h.words === "300 dollars")?.tone).not.toBe("good");
    expect(p.highlights.find((h) => h.words === "2 in 10")?.tone).toBe("plain");
    expect(p.moments.length).toBe(1);
    expect(p.end.mode).toBe("loop");
  });
});

describe("proposal tones", () => {
  it("never proposes the good colour for bad news, and starts key words plain", () => {
    expect(proposeTone("middle of the day", "Most calls go to voicemail in the middle of the day.", true, true)).toBe("plain");
    expect(proposeTone("full for weeks", "The calendar is full for weeks.", true, true)).toBe("plain");
    expect(proposeTone("every lead", "Then you keep every lead.", true, true)).toBe("good");
    expect(proposeTone("300 dollars", "That costs about 300 dollars a week.", true, true)).toBe("bad");
    expect(proposeTone("5 minutes", "Answer within 5 minutes.", false, true)).toBe("plain");
  });
  it("makes moments of at least about 3 s that end on a sentence end and list the numbers said", () => {
    const p = propose(clip, settings, look);
    const r = run(p);
    const m = r.data.moments[0];
    expect((m.to - m.from) / 30).toBeGreaterThanOrEqual(2.9);
    expect(p.moments[0].text).toContain("5 minutes");
    expect(r.problems.filter((x) => x.level === "error")).toEqual([]);
  });
  it("lists numbers with their units for a moment's text", () => {
    expect(numberTexts([{ w: "only" }, { w: "2" }, { w: "in" }, { w: "10" }, { w: "calls," }, { w: "about" }, { w: "2.3%." }])).toEqual(["2 in 10 calls", "2.3%"]);
  });
});

describe("plan lint", () => {
  it("passes a sound plan and lays it out speaker, card, speaker", () => {
    const r = run(base());
    expect(errors(base())).toBe("");
    expect(r.data.layouts.map((l) => l.layout)).toEqual(["speaker", "card", "speaker"]);
    expect(r.data.hook.from).toBe(0);
    expect(r.data.hook.to).toBeGreaterThanOrEqual(30);
    expect(r.data.hook.to).toBeLessThanOrEqual(r.data.layouts[1].from);
  });
  it("finds anchors word for word, ignoring case and punctuation", () => {
    expect(findPhrase(words, "answer every CALL")).toBeGreaterThan(0);
    expect(findPhrase(words, "answer all calls")).toBe(-1);
  });
  it("fails an anchor that is never said", () => {
    const p = base();
    p.moments[0].from = "pick up the phone";
    expect(errors(p)).toMatch(/not said/);
  });
  it("fails a number on screen that the clip never says", () => {
    const p = base();
    p.moments[0].text = ["7 minutes"];
    expect(errors(p)).toMatch(/never said/);
    const q = base();
    q.hook.text = "Answer in 3 minutes";
    expect(errors(q)).toMatch(/hook: the number 3/);
  });
  it("fails a cost in the good colour", () => {
    const p = base();
    p.highlights = [{ words: "300 dollars", tone: "good" }];
    expect(errors(p)).toMatch(/cost or loss/);
  });
  it("fails a full-screen graphic that runs too long and one that covers the first second", () => {
    const p = base();
    p.moments = [{ id: "g1", layout: "graphic", from: "Most teams", to: "every lead", idea: "x", text: [] }];
    expect(errors(p)).toMatch(/full-screen graphic lasts/);
    expect(errors(p)).toMatch(/first 1.4 s/);
  });
  it("fails overlapping moments", () => {
    const p = base();
    p.moments.push({ id: "g2", layout: "card", from: "every call", to: "every lead", idea: "y", text: [] });
    expect(errors(p)).toMatch(/overlap/);
  });
  it("fails a call to action that lands while a graphic is up", () => {
    const p = base();
    p.end = { mode: "cta", line: "Follow for more" };
    p.moments[0].to = "it takes";
    expect(errors(p, { ...settings, end: { mode: "cta", line: "Follow for more", sub: "", dur: 2.6 } })).toMatch(/call to action/);
  });
  it("fails a real logo the speaker never names", () => {
    const p = base();
    p.moments[0].named = [{ name: "Example Corp", file: "logo.svg", source: "their site" }];
    expect(errors(p)).toMatch(/never named/);
  });
  it("adds framing steps so something changes every few seconds", () => {
    const p = base();
    p.moments = [];
    const r = run(p);
    const marks = [0, r.data.hook.to, ...r.data.framing.map((f) => f.at), r.data.durationInFrames].sort((a, b) => a - b);
    const gaps = marks.slice(1).map((m, i) => (m - marks[i]) / 30);
    expect(Math.max(...gaps)).toBeLessThanOrEqual(5.5);
    expect(r.problems.some((x) => /no graphic moment/.test(x.what))).toBe(true);
  });
});

describe("lint", () => {
  it("cuts to the card 0.4 s before the first word, and the hook owns the first 1.4 s", () => {
    const r = run(base());
    const m = r.data.moments[0];
    expect(m.open).toBe(m.from - Math.round(LAYOUT.leadSec * 30));
    expect(r.data.layouts[1].from).toBe(m.open);
  });
  it("warns about a moment too short to read and a short that is mostly not the speaker", () => {
    const p = base();
    p.moments[0].to = "Answer every call within";
    expect(run(p).problems.some((x) => x.level === "warn" && /needs about 3 s/.test(x.what))).toBe(true);
    const q = base();
    q.moments = [{ id: "g1", layout: "card", from: "Most teams", to: "every lead", idea: "x", text: ["2 in 10"] }];
    expect(run(q).problems.some((x) => /not full screen/.test(x.what))).toBe(true);
  });
  it("tags every problem with a kind, and never lets a number or an anchor be accepted", () => {
    const p = base();
    p.moments[0].text = ["7 minutes"];
    p.moments[0].from = "pick up the phone";
    const probs = run(p).problems;
    expect(probs.every((x) => x.kind)).toBe(true);
    expect(probs.some((x) => x.kind === "anchors")).toBe(true);
    expect(ACCEPTABLE).not.toContain("numbers");
    expect(ACCEPTABLE).not.toContain("anchors");
    expect(ACCEPTABLE).toContain("captions");
  });
  it("pages the captions in sentence case when the settings ask", () => {
    const r = run(base(), { ...settings, captions: { ...settings.captions, case: "sentence" } });
    const answer = r.data.pages.find((x) => /answer every/i.test(x.text))!;
    expect(answer.text.startsWith("Answer")).toBe(true);
  });
});

describe("layout timeline", () => {
  it("cuts before the word so the graphic lands on it, and joins close card moments into one stretch", () => {
    const m = (id: string, from: number, to: number) => ({ id, layout: "card" as const, from, to, idea: "", builds: {}, text: [], named: [], media: null });
    const segs = layoutTimeline([m("a", 100, 200), m("b", 210, 300)], 600, 30);
    expect(segs.map((s) => s.layout)).toEqual(["speaker", "card", "speaker"]);
    expect(segs[1].from).toBe(88);
    expect(segs[1].to).toBe(300);
  });
});

describe("graphics source scan", () => {
  it("finds shown numbers and skips style values", () => {
    const src = `const a = "48px"; const w = "50%"; const b = <div>{"About 7 calls"}</div>; const c = "rgba(0,0,0,0.5)";`;
    const found = numbersInSource(src).map((x) => x.text);
    expect(found).toEqual(["About 7 calls"]);
  });
});

import { placeholderCheck } from "../checks";
import { graphicsStub } from "../studio";

describe("placeholder check", () => {
  it("sees a stub as placeholders and a built component as done", () => {
    const d = run(base()).data;
    expect(placeholderCheck(d, graphicsStub("C01", [{ id: "g1", idea: "a timer" }]), true).pass).toBe(false);
    expect(placeholderCheck(d, "export const GRAPHICS = {\n  g1: () => null,\n};", true).pass).toBe(true);
  });
});

import { badNews, goodColourProblem, longSpeakerStretches } from "../plan";

describe("layout timeline leads", () => {
  it("gives every card moment the same 0.4 s lead, not only the first", () => {
    const m = (id: string, from: number, to: number) => ({ id, layout: "card" as const, from, to, idea: "", builds: {}, text: [], named: [], media: null });
    const move = Math.round(LAYOUT.leadSec * 30);
    const segs = layoutTimeline([m("g1", 100, 200), m("g2", 400, 500), m("g3", 700, 800)], 900, 30);
    for (const id of ["g1", "g2", "g3"]) {
      const sg = segs.find((s) => s.moment === id)!;
      expect(sg.from, id).toBe({ g1: 100, g2: 400, g3: 700 }[id]! - move);
    }
  });
  it("keeps one stretch when the next card moment is close", () => {
    const m = (id: string, from: number, to: number) => ({ id, layout: "card" as const, from, to, idea: "", builds: {}, text: [], named: [], media: null });
    const segs = layoutTimeline([m("g1", 100, 200), m("g2", 205, 300)], 600, 30);
    expect(segs.filter((s) => s.layout === "card").length).toBe(1);
  });
});

describe("long speaker stretches", () => {
  const fps = 30;
  const ws = "So here is the thing about it. We tried Acme for a while and it took 40 minutes a day. Then it got better.".split(" ")
    .map((w, i) => ({ w, from: 30 + i * 30 }));
  it("warns past about 15 s full screen and names what a graphic could show", () => {
    const segs = [{ layout: "speaker" as const, from: 0, to: 20 * fps }, { layout: "card" as const, from: 600, to: 700, moment: "g1" }];
    const got = longSpeakerStretches(segs, ws, fps, ["the thing"]);
    expect(got.length).toBe(1);
    expect(got[0].concrete).toContain("40 minutes");
    expect(got[0].concrete).toContain("Acme");
    expect(got[0].concrete).toContain("the thing");
    expect(got[0].concrete).not.toContain("We");
  });
  it("is quiet for a stretch of 15 s or less", () => {
    expect(longSpeakerStretches([{ layout: "speaker" as const, from: 0, to: 15 * fps }], ws, fps)).toEqual([]);
  });
  it("shows up in the plan lint", () => {
    const p = base();
    p.moments = [];
    const r = run(p);
    const long = (r.data.durationInFrames / 30) > 15;
    expect(r.problems.some((x) => /full screen for .* in a row|aim for at most about 15 s/.test(x.what))).toBe(long);
  });
});

describe("the good colour on bad news, captions and graphic labels", () => {
  it("knows a low count said as a problem is bad news", () => {
    expect(badNews("only about 38%")).toBe(true);
    expect(badNews("Then you keep every lead.")).toBe(false);
    expect(goodColourProblem({ words: "only about 38%", tone: "good" }, "")?.level).toBe("error");
    expect(goodColourProblem({ words: "38%", tone: "good" }, "We answer only about 38% of calls.")?.level).toBe("warn");
    expect(goodColourProblem({ words: "38%", tone: "good", good_because: "up from 10%" }, "We answer only about 38% of calls.")).toBeNull();
    expect(goodColourProblem({ words: "every lead", tone: "good" }, "Then you keep every lead.")).toBeNull();
  });
  it("proposes the loss colour, never the good one, for a label said as bad news", () => {
    expect(proposeTone("2 in 10 calls", "Most teams answer only 2 in 10 calls.", false, true, true)).toBe("bad");
    expect(proposeTone("2 in 10 calls", "Most teams answer only 2 in 10 calls.", false, false, true)).toBe("plain");
    expect(proposeTone("2 in 10 calls", "Most teams answer only 2 in 10 calls.", true, true, true)).toBe("plain");
    expect(proposeTone("5 minutes", "Answer every call within 5 minutes.", false, true, true)).toBe("plain");
    const p = propose(clip, settings, look);
    expect(p.moments[0].tones?.map((t) => t.words)).toEqual(p.moments[0].text);
    expect(p.moments[0].tones?.every((t) => t.tone !== "good")).toBe(true);
  });
  it("lint fails a graphic label in the good colour that is bad news, and warns when only its sentence is", () => {
    const p = base();
    p.moments[0].text = ["5 minutes", "only 5 minutes"];
    p.moments[0].tones = [{ words: "only 5 minutes", tone: "good" }];
    expect(errors(p)).toMatch(/g1: label "only 5 minutes" in the good colour is bad news/);
    const q = base();
    q.moments = [{ id: "g1", layout: "card", from: "Most teams", to: "every lead", idea: "x", text: ["2 in 10"], tones: [{ words: "2 in 10", tone: "good" }] }];
    const probs = run(q).problems.filter((x) => /label "2 in 10"/.test(x.what));
    expect(probs.length).toBe(1);
    expect(probs[0].level).toBe("warn");
    expect(probs[0].kind).toBe("highlights");
    const ok = base();
    ok.moments[0].tones = [{ words: "5 minutes", tone: "good" }];
    expect(run(ok).problems.some((x) => /label/.test(x.what))).toBe(false);
    expect(run(ok).data.moments[0].tones).toEqual({ "5 minutes": "good" });
  });
  it("lint does the same for caption highlights", () => {
    const p = base();
    p.highlights = [{ words: "only 2 in 10", tone: "good" }];
    expect(errors(p)).toMatch(/highlight "only 2 in 10" is bad news/);
    const q = base();
    q.highlights = [{ words: "2 in 10", tone: "good" }];
    expect(run(q).problems.some((x) => x.level === "warn" && /highlight "2 in 10" is said as bad news/.test(x.what))).toBe(true);
  });
});
