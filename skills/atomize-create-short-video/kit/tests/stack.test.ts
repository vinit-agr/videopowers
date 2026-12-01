/**
 * The stack structure (plan `structure: "stack"`): hook full screen, one smooth move into the bottom (full width,
 * full bleed), the graphics on the stage above, the reward on the stage or one move back. Geometry and lint.
 */
import { describe, expect, it } from "vitest";
import { CANVAS, CAPTIONS, SAFE, STACK } from "../../templates/studio/src/runtime/defaults";
import {
  bottom, captionRect, faceBox, hookRect, inside, intersects, moveAt, moveFrames, SAFE_RECT, stackPlacement, STACK_PANEL, STACK_WIN, stateAt, Timing,
} from "../../templates/studio/src/runtime/geometry";
import { idle, soft, stagger } from "../../templates/studio/src/runtime/motion";
import { NEUTRAL, resolveLook } from "../../templates/studio/src/runtime/look";
import type { Seg, ShortData } from "../../templates/studio/src/runtime/types";
import { stackChecks } from "../checks";
import { buildCutList, outWords } from "../cut";
import { derive, Plan, propose, stackTimeline } from "../plan";
import { keyFrames, layoutReport } from "../sheet";
import { DEFAULT_SETTINGS, Settings } from "../workspace";
import { clipFixture } from "./fixture";

const fps = 30;
const SOURCES = [
  { src: { w: 3840, h: 2160 }, face: { x: 0.497, y: 0.427 } },
  { src: { w: 1920, h: 1080 }, face: { x: 0.45, y: 0.4 } },
  { src: { w: 1280, h: 720 }, face: { x: 0.5, y: 0.42 } },
];

function timing(layouts: Seg[], src = SOURCES[0], over: Partial<Timing> = {}): Timing & Pick<ShortData, "durationInFrames"> {
  return {
    durationInFrames: 900, fps, layouts, framing: [], face: src.face, video: { src: "x.mp4", ...src.src },
    speaker: { zoom: 1, minFaceTop: 447 }, hook: { text: "A hook", accent: "", from: 0, to: 97, lines: ["A hook"] },
    end: { mode: "loop", from: 900, line: "", sub: "" }, ...over,
  };
}
const STACKED: Seg[] = [
  { layout: "speaker", from: 0, to: 90 },
  { layout: "stack", from: 90, to: 900, moment: "g1" },
];

describe("stack geometry", () => {
  it("puts the speaker in the bottom, full width and full bleed: no margin, no card, no gap", () => {
    expect(STACK_WIN).toEqual({ x: 0, y: STACK.top, w: CANVAS.w, h: CANVAS.h - STACK.top });
    expect(bottom(STACK_WIN)).toBe(CANVAS.h);
    // the speaker takes a bit under half the frame (about 47 %), the stage above it inside the safe box with a small gap
    expect(STACK_WIN.h / CANVAS.h).toBeGreaterThanOrEqual(0.44);
    expect(STACK_WIN.h / CANVAS.h).toBeLessThanOrEqual(0.5);
    expect(inside(STACK_PANEL, SAFE_RECT)).toBe(true);
    expect(STACK_WIN.y - bottom(STACK_PANEL)).toBe(STACK.gap);
    expect([STACK_PANEL.x, STACK_PANEL.w]).toEqual([SAFE.x, SAFE.w]);
    const s = stateAt(timing(STACKED), 400);
    expect(s.speaker.win).toEqual(STACK_WIN);
    expect(s.speaker.radius).toBe(0);
  });
  it("frames the face between the window's top and the caption band, for usual talking-head footage", () => {
    for (const { src, face } of SOURCES) {
      const p = stackPlacement(src, face);
      expect(p.fits).toBe(true);
      const fb = faceBox(p, src, face);
      expect(fb.y).toBeGreaterThanOrEqual(STACK_WIN.y);
      expect(bottom(fb)).toBeLessThanOrEqual(CAPTIONS.band.top);
      expect(fb.x + fb.w / 2).toBeCloseTo(CANVAS.w / 2, -1);
      // the footage covers the window
      expect(p.x).toBeLessThanOrEqual(0);
      expect(p.y).toBeLessThanOrEqual(STACK_WIN.y);
      expect(p.x + src.w * p.scale).toBeGreaterThanOrEqual(CANVAS.w);
      expect(p.y + src.h * p.scale).toBeGreaterThanOrEqual(CANVAS.h);
    }
  });
  it("keeps the head clear of the window's top and the face and captions clear of the platforms' buttons", async () => {
    const { PLATFORM } = await import("../../templates/studio/src/runtime/defaults");
    for (const { src, face } of SOURCES) {
      const fb = faceBox(stackPlacement(src, face), src, face);
      expect(fb.y - STACK_WIN.y).toBeGreaterThanOrEqual(40);
      expect(fb.y + fb.h / 2).toBeGreaterThanOrEqual(1200);
      expect(fb.y + fb.h / 2).toBeLessThanOrEqual(1300);
      expect(fb.x + fb.w).toBeLessThanOrEqual(PLATFORM.rightUi);
    }
    expect(CAPTIONS.band.bottom).toBeLessThanOrEqual(PLATFORM.bottomUi);
    expect(CAPTIONS.y).toBeGreaterThanOrEqual(1490);
    expect(CAPTIONS.y).toBeLessThanOrEqual(1510);
  });
  it("shows the speaker at the preferred zoom when the face fits there, even when it sits high", async () => {
    const { STACK } = await import("../../templates/studio/src/runtime/defaults");
    const { stackZooms } = await import("../../templates/studio/src/runtime/geometry");
    expect(stackZooms()[0]).toBe(STACK.zoom);
    expect(stackPlacement({ w: 3840, h: 2160 }, { x: 0.5, y: 0.4 }).zoom).toBe(STACK.zoom);
    expect(stackPlacement({ w: 3840, h: 2160 }, { x: 0.5, y: 0.445 }).zoom).toBeGreaterThan(STACK.zoom);
  });
    it("says when no zoom fits a face that sits too low in the footage", () => {
    expect(stackPlacement({ w: 1920, h: 1080 }, { x: 0.5, y: 0.85 }).fits).toBe(false);
  });
  it("keeps the captions at the same y in full screen, during the move and in the stack, on the speaker", () => {
    const t = timing(STACKED);
    const ys = [10, 95, 100, 105, 111, 400].map((f) => captionRect(stateAt(t, f), 500).y);
    expect(new Set(ys).size).toBe(1);
    for (const f of [91, 100, 111, 400]) {
      const s = stateAt(t, f);
      expect(inside(captionRect(s, 500), s.speaker.win)).toBe(true);
    }
  });
  it("moves once, calmly: monotonic, no overshoot, over STACK.moveSec, then holds", () => {
    const n = moveFrames(fps);
    expect(n / fps).toBeGreaterThanOrEqual(0.6);
    expect(n / fps).toBeLessThanOrEqual(0.8);
    let last = -1;
    for (let f = 90; f <= 90 + n + 5; f++) {
      const k = moveAt(STACKED, 1, f, fps)!;
      expect(k).toBeGreaterThanOrEqual(last);
      expect(k).toBeLessThanOrEqual(1);
      last = k;
    }
    expect(moveAt(STACKED, 1, 90 + n, fps)).toBe(1);
    expect(moveAt(STACKED, 0, 50, fps)).toBeNull();
  });
  it("never leaves a gap during the move, and only uncovers the stage above the speaker", () => {
    const t = timing(STACKED);
    for (let f = 88; f < 90 + moveFrames(fps) + 3; f++) {
      const s = stateAt(t, f);
      const w = s.speaker.win, p = s.speaker.place;
      expect(p.x).toBeLessThanOrEqual(w.x + 0.5);
      expect(p.y).toBeLessThanOrEqual(w.y + 0.5);
      expect(p.x + t.video.w * p.scale).toBeGreaterThanOrEqual(CANVAS.w - 0.5);
      expect(p.y + t.video.h * p.scale).toBeGreaterThanOrEqual(CANVAS.h - 0.5);
      if (s.panel && s.panel.rect.h > 0) expect(intersects(s.panel.rect, w)).toBe(false);
      // the hook has faded before any of the stage shows
      if (s.panel && s.panel.rect.h > 0 && f < 300) expect(s.hook === null || s.hook.opacity === 0 || !intersects(hookRect(1, 62, false), s.panel.rect)).toBe(true);
    }
  });
  it("moves back once for a reward on the speaker, and covers the stage again", () => {
    const segs: Seg[] = [...STACKED.slice(0, 1), { layout: "stack", from: 90, to: 600, moment: "g1" }, { layout: "speaker", from: 600, to: 900 }];
    const t = timing(segs);
    expect(stateAt(t, 600).move).toBeGreaterThan(0.9);
    expect(stateAt(t, 600 + moveFrames(fps)).move).toBeNull();
    expect(stateAt(t, 700).speaker.win).toEqual({ x: 0, y: 0, w: CANVAS.w, h: CANVAS.h });
    expect(stateAt(t, 600 + 5).graphics?.seg.layout).toBe("stack");
  });
  it("gives the graphics way to the end card in the stack, the speaker staying in the bottom", () => {
    const segs: Seg[] = [STACKED[0], { layout: "stack", from: 90, to: 800, moment: "g1" }, { layout: "stack", from: 800, to: 900, moment: "end" }];
    const t = timing(segs);
    const a = stateAt(t, 801), b = stateAt(t, 830);
    expect(a.speaker.win).toEqual(STACK_WIN);
    expect(a.panel?.moment).toBe("end");
    expect(a.graphics?.opacity).toBeGreaterThan(0.5);
    expect(b.graphics).toBeNull();
  });
});

describe("stack checks", () => {
  const data = (layouts: Seg[]) => ({ ...timing(layouts), pages: [], moments: [], words: [], sfx: [], id: "C01", width: 1080, height: 1920 } as unknown as ShortData);
  it("pass a hook, one move and a stack", () => {
    const r = stackChecks(data(STACKED));
    expect(r.map((x) => x.name)).toEqual(["stack: speaker full bleed", "stack: one move each way at most", "stack: captions on the speaker", "stack: face in the window"]);
    expect(r.every((x) => x.pass)).toBe(true);
  });
  it("fail a second move in, and a stack with no full-screen hook", () => {
    const twice: Seg[] = [...STACKED.slice(0, 1), { layout: "stack", from: 90, to: 300 }, { layout: "speaker", from: 300, to: 500 }, { layout: "stack", from: 500, to: 900 }];
    expect(stackChecks(data(twice)).find((x) => x.name.includes("one move"))!.pass).toBe(false);
    expect(stackChecks(data([{ layout: "stack", from: 0, to: 900 }])).find((x) => x.name.includes("one move"))!.pass).toBe(false);
  });
  it("add nothing to a classic short", () => {
    expect(stackChecks(data([{ layout: "speaker", from: 0, to: 900 }]))).toEqual([]);
  });
});

describe("stack plans", () => {
  const look = resolveLook(NEUTRAL, null, true);
  const clip = clipFixture();
  const cut = buildCutList(clip, 30, { maxPause: 0.5, keepPause: 0.3, applySync: true });
  const words = outWords(clip, cut);
  const settings: Settings = { ...DEFAULT_SETTINGS, end: { mode: "thumbnail", line: "Watch the full video", sub: "", dur: 1.5 } };
  const run = (p: Plan) => derive({ clip, plan: p, cut, words, look, settings, video: { src: "s.mp4", w: 1920, h: 1080 },
    publicPath: (f) => f, fileExists: () => true, thumbnail: "lib/thumb.png", mediaInfo: () => null });
  const base = (): Plan => ({
    ...propose(clip, settings, look), structure: "stack", end: { mode: "thumbnail", line: "Watch the full video" },
    moments: [
      { id: "g1", layout: "card", from: "That costs", to: "a week", text: ["300 dollars"], idea: "a price tag" },
      { id: "g2", layout: "card", from: "Taste every dish", to: "every guest", builds: ["5 minutes"], text: ["5 minutes"], idea: "a timer" },
    ],
  });
  it("lays out hook, one move, one stack stretch and the end card on the stage", () => {
    const { data, problems } = run(base());
    expect(problems.filter((p) => p.level === "error")).toEqual([]);
    expect(data.layouts.map((l) => l.layout)).toEqual(["speaker", "stack", "stack"]);
    expect(data.layouts[2].moment).toBe("end");
    expect(data.moments.every((m) => m.layout === "stack")).toBe(true);
    expect(data.structure).toEqual({ type: "stack", reward: "graphics" });
    // the hook fades with the move's start, before the stage shows
    expect(data.hook.to).toBe(data.layouts[1].from + Math.round(0.25 * fps));
    expect(stackChecks(data).every((r) => r.pass)).toBe(true);
    expect(layoutReport(data).some((l) => l.startsWith("move into the stack"))).toBe(true);
    expect(keyFrames(data).some((k) => k.label === "move")).toBe(true);
  });
  it("refuses b-roll and full-screen graphics in a stack", () => {
    const p = base();
    p.moments[0] = { id: "b1", layout: "broll", from: "That costs", to: "a week", idea: "a till", media: { file: "x.mp4", credit: "lib" } };
    expect(run(p).problems.some((x) => x.level === "error" && x.what.includes("one move and one stage"))).toBe(true);
  });
  it("refuses a reward on the speaker with the thumbnail end card (a second move), and moves back once without it", () => {
    expect(run({ ...base(), reward: "speaker" }).problems.some((x) => x.level === "error" && x.what.includes("second move"))).toBe(true);
    const p: Plan = { ...base(), reward: "speaker", end: { mode: "loop" } };
    p.moments = [p.moments[0]];
    const { data } = run(p);
    expect(data.layouts.map((l) => l.layout)).toEqual(["speaker", "stack", "speaker"]);
    expect(stackChecks(data).find((r) => r.name.includes("one move"))!.pass).toBe(true);
  });
  it("keeps the stack timeline pure: open LAYOUT.leadSec before the first word, to the end for a reward on the stage", () => {
    const ms = [{ id: "a", layout: "stack" as const, from: 120, to: 300, idea: "", builds: {}, text: [], named: [], media: null }];
    expect(stackTimeline(ms, 900, fps, "graphics")).toEqual([{ layout: "speaker", from: 0, to: 108 }, { layout: "stack", from: 108, to: 900, moment: "a" }]);
    expect(stackTimeline(ms, 900, fps, "speaker").map((s) => s.layout)).toEqual(["speaker", "stack", "speaker"]);
  });
});

describe("playful motion", () => {
  it("springs softly: at most a few percent past the target, at rest at 1", () => {
    let peak = 0;
    for (let i = 0; i <= 200; i++) peak = Math.max(peak, soft(i / 200));
    expect(peak).toBeGreaterThan(1);
    expect(peak).toBeLessThanOrEqual(1.04 + 1e-6);
    expect(soft(1)).toBeCloseTo(1, 6);
    expect(soft(0)).toBeCloseTo(0, 6);
    let p6 = 0;
    for (let i = 0; i <= 200; i++) p6 = Math.max(p6, soft(i / 200, 0.5));
    expect(p6).toBeLessThanOrEqual(1.06 + 1e-6);
  });
  it("staggers items in order and idles gently", () => {
    expect(stagger(0.3, 0, 3)).toBeGreaterThan(stagger(0.3, 2, 3));
    expect(stagger(1, 2, 3)).toBeCloseTo(1, 6);
    for (let f = 0; f < 200; f++) expect(Math.abs(idle(f, fps))).toBeLessThanOrEqual(3);
  });
});

describe("readable graphics", () => {
  it("finds text under the minimum size, literal or through a constant", async () => {
    const { smallTextInSource } = await import("../checks");
    const src = `const TAG = 28;\nconst LABEL = 44;\nconst a = { fontSize: 20 };\nconst b = { fontSize: TAG };\nconst c = { fontSize: LABEL };\n<div style={{ fontSize: sizes.label }} />\n<text fontSize={30} />`;
    expect(smallTextInSource(src).map((x) => x.px)).toEqual([20, 28, 30]);
    expect(smallTextInSource("const s = { fontSize: 36 };")).toEqual([]);
  });
  it("fails a graphic that leaves most of the stage unused, as an error in a stack", async () => {
    const { usageResult } = await import("../checks");
    const small = usageResult([{ id: "g1", w: 0.45, h: 0.3 }], true);
    expect(small.pass).toBe(false);
    expect(small.level).toBe("error");
    expect(usageResult([{ id: "g1", w: 0.45, h: 0.3 }], false).level).toBe("warn");
    expect(usageResult([{ id: "g1", w: 0.75, h: 0.6 }], true).pass).toBe(true);
  });
  it("gives each render a private temp folder and removes only that, never another job's bundles", async () => {
    const fs = await import("node:fs");
    const os = await import("node:os");
    const path = await import("node:path");
    const { withBundleCleanup } = await import("../studio");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bundles-"));
    fs.mkdirSync(path.join(dir, "remotion-webpack-bundle-old"));
    let priv = "";
    withBundleCleanup((env, tmp) => {
      priv = tmp;
      expect(env.TMPDIR).toBe(tmp);
      expect(env.TEMP).toBe(tmp);
      fs.mkdirSync(path.join(tmp, "remotion-webpack-bundle-mine"));
      // another Remotion job on the machine writes its bundle into the shared temp folder meanwhile
      fs.mkdirSync(path.join(dir, "remotion-webpack-bundle-other-job"));
    }, dir);
    expect(fs.existsSync(priv)).toBe(false);
    expect(fs.readdirSync(dir).sort()).toEqual(["remotion-webpack-bundle-old", "remotion-webpack-bundle-other-job"]);
    fs.rmSync(dir, { recursive: true, force: true });
  });
  it("takes over a render lock whose owner is gone, and releases it", async () => {
    const fs = await import("node:fs");
    const os = await import("node:os");
    const path = await import("node:path");
    const { withRenderLock } = await import("../studio");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lock-"));
    const lock = path.join(dir, "atomize-short-render.lock");
    fs.mkdirSync(lock);
    fs.writeFileSync(path.join(lock, "pid"), "999999");
    expect(withRenderLock(() => fs.existsSync(lock), dir, 10)).toBe(true);
    expect(fs.existsSync(lock)).toBe(false);
    fs.rmSync(dir, { recursive: true, force: true });
  });
  it("treats a lock as stale when its pid now belongs to another process or it is too old", async () => {
    const { staleLock, LOCK_MAX_AGE_MS } = await import("../studio");
    const now = 1e12;
    const live = () => true;
    expect(staleLock({ pid: 42, started: "Mon 1", at: now }, now, live, () => "Mon 1")).toBeNull();
    expect(staleLock({ pid: 42, started: "Mon 1", at: now }, now, live, () => "Tue 2")).toMatch(/another process/);
    expect(staleLock({ pid: 42, started: "Mon 1", at: now }, now, () => false, () => null)).toMatch(/gone/);
    expect(staleLock({ pid: 42, at: now - LOCK_MAX_AGE_MS - 1 }, now, live, () => null)).toMatch(/held for over/);
    // an old-style lock (a bare pid) with a live owner still waits
    expect(staleLock({ pid: 42 }, now, live, () => null)).toBeNull();
  });
  it("is re-entrant within one process (a draft picks its version under the lock, then renders under it)", async () => {
    const fs = await import("node:fs");
    const os = await import("node:os");
    const path = await import("node:path");
    const { withRenderLock } = await import("../studio");
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lock-"));
    expect(withRenderLock(() => withRenderLock(() => 7, dir, 10), dir, 10)).toBe(7);
    expect(fs.existsSync(path.join(dir, "atomize-short-render.lock"))).toBe(false);
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe("render entries", () => {
  it("import only the shorts being rendered, so another short's broken graphics never break this one", async () => {
    const { entrySource, jobIds } = await import("../studio");
    const src = entrySource(["C02"]);
    expect(src).toContain(`from "../shorts/C02/graphics"`);
    expect(src).not.toContain("C01");
    expect(src).toContain("registerRoot(makeRoot(SHORTS))");
    expect(entrySource([])).not.toContain("../shorts/");
    expect(jobIds([{ comp: "short-C03", frame: 0, out: "a" }, { comp: "look", frame: 0, out: "b" }])).toEqual(["C03"]);
  });
  it("are written for the call and removed after it", async () => {
    const fs = await import("node:fs");
    const os = await import("node:os");
    const path = await import("node:path");
    const { withEntry } = await import("../studio");
    const studio = fs.mkdtempSync(path.join(os.tmpdir(), "studio-"));
    fs.mkdirSync(path.join(studio, "src"));
    fs.writeFileSync(path.join(studio, "src", "Root.tsx"), "export const makeRoot = () => null;");
    let seen = "";
    withEntry(studio, ["C01"], (entry) => {
      seen = path.join(studio, entry);
      expect(fs.readFileSync(seen, "utf8")).toContain("../shorts/C01/data.json");
    });
    expect(fs.existsSync(seen)).toBe(false);
    // a studio from before entries: start --update first
    fs.writeFileSync(path.join(studio, "src", "Root.tsx"), "export const Root = () => null;");
    expect(() => withEntry(studio, ["C01"], () => 0)).toThrow(/start --update/);
    fs.rmSync(studio, { recursive: true, force: true });
  });
});

describe("counts land on the word", () => {
  it("flags count-ups timed on their own and accepts countUp", async () => {
    const { lateCountsInSource, countResult } = await import("../checks");
    expect(lateCountsInSource("const a = `${countTo(0, 5, p)}%`;")).toHaveLength(1);
    expect(lateCountsInSource("const a = Math.round(10 * calm(k));")).toHaveLength(1);
    expect(lateCountsInSource("const a = `${(2.3 * calm(h)).toFixed(1)}%`;")).toHaveLength(1);
    expect(lateCountsInSource("const a = `${countUp(2.3, t23, 1)}%`; const w = 2.3 * soft(landOn(t23));")).toEqual([]);
    expect(countResult("countTo(0, 5, p)", true).pass).toBe(false);
    expect(countResult("countUp(5, t5)", true).pass).toBe(true);
  });
});

describe("the note ending", () => {
  const look = resolveLook(NEUTRAL, null, true);
  const clip = clipFixture();
  const cut = buildCutList(clip, 30, { maxPause: 0.5, keepPause: 0.3, applySync: true });
  const words = outWords(clip, cut);
  const settings: Settings = { ...DEFAULT_SETTINGS, end: { mode: "note", line: "", sub: "", dur: 0 } };
  const run = (p: Plan) => derive({ clip, plan: p, cut, words, look, settings, video: { src: "s.mp4", w: 1920, h: 1080 },
    publicPath: (f) => f, fileExists: () => true, mediaInfo: () => null });
  const plan = (): Plan => ({
    ...propose(clip, settings, look), structure: "stack",
    moments: [{ id: "g1", layout: "stack", from: "That costs", to: "every guest", text: ["300 dollars"], idea: "a price tag" }],
  });
  it("is proposed from the settings with its default line, and adds no end card", async () => {
    const { END } = await import("../../templates/studio/src/runtime/defaults");
    const p = plan();
    expect(p.end).toEqual({ mode: "note", line: END.noteLine });
    const { data, problems } = run(p);
    expect(problems.filter((x) => x.level === "error")).toEqual([]);
    expect(data.layouts.some((l) => l.moment === "end")).toBe(false);
    expect(data.layouts[data.layouts.length - 1].layout).toBe("stack");
    expect(data.end.from).toBe(data.durationInFrames - Math.round(END.noteSec * 30));
  });
  it("sits small and quiet at the stage's bottom right, clear of the platforms' buttons and the speaker", async () => {
    const { END, PLATFORM, LIMITS } = await import("../../templates/studio/src/runtime/defaults");
    const { noteRect } = await import("../../templates/studio/src/runtime/geometry");
    expect(END.noteSize).toBeGreaterThanOrEqual(26);
    expect(END.noteSize).toBeLessThanOrEqual(30);
    expect(END.noteSize).toBeLessThan(LIMITS.minTextPx); // the one exemption from the text size check
    for (const st of [true, false]) {
      const r = noteRect(END.noteLine.length, st);
      expect(inside(r, SAFE_RECT)).toBe(true);
      expect(r.x + r.w).toBeLessThanOrEqual(PLATFORM.rightUi);
      expect(r.y + r.h).toBeLessThanOrEqual(PLATFORM.bottomUi);
    }
    const r = noteRect(END.noteLine.length, true);
    expect(r.y + r.h).toBeLessThanOrEqual(STACK_WIN.y);
    expect(r.y).toBeGreaterThan(STACK_PANEL.y + STACK_PANEL.h / 2);
  });
  it("reads note words in the settings and the notes", async () => {
    const { endModeName } = await import("../workspace");
    expect(endModeName("note")).toBe("note");
    expect(endModeName("small note")).toBe("note");
  });
});
