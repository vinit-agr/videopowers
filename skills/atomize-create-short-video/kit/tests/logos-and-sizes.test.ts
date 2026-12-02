/**
 * Logos and sizes: b-roll in a stack fills the whole top above the speaker's window, named real logos reach the
 * graphics (copied, with a src, drawn with <Logo>), and graphics kept at a moderate size (no hero type past
 * 150 px, no single object blown up to fill the stage).
 */
import { describe, expect, it } from "vitest";
import { CANVAS, LAYOUT, LIMITS, STACK } from "../../templates/studio/src/runtime/defaults";
import { mediaFit, STACK_TOP, stateAt, Timing } from "../../templates/studio/src/runtime/geometry";
import { NEUTRAL, resolveLook } from "../../templates/studio/src/runtime/look";
import type { Moment, Seg, ShortData } from "../../templates/studio/src/runtime/types";
import { bigTextInSource, bigTextResult, namedResult, objectResult, openFrames, oversizedBlobs, stackChecks, smallTextInSource, undrawnNamed } from "../checks";
import { buildCutList, outWords } from "../cut";
import { blobsOf } from "../media";
import { derive, Plan, propose } from "../plan";
import { keyFrames } from "../sheet";
import { DEFAULT_SETTINGS, Settings } from "../workspace";
import { clipFixture } from "./fixture";

const fps = 30;
const mom = (id: string, from: number, to: number, media = false): Moment => ({
  id, layout: "stack", from, open: from, to, idea: "", builds: {}, text: [], named: [],
  media: media ? { src: "lib/C01/desk.mp4", trimBefore: 15, credit: "library", focus: { x: 0.4, y: 0.5 }, w: 1920, h: 1080 } : null,
});
const LAYOUTS: Seg[] = [{ layout: "speaker", from: 0, to: 90 }, { layout: "stack", from: 90, to: 900, moment: "g1" }];
const MOMENTS = [mom("g1", 90, 300), mom("b1", 300, 420, true), mom("g2", 420, 900)];
function short(moments: Moment[] = MOMENTS, layouts: Seg[] = LAYOUTS): ShortData {
  const t: Timing & { moments: Moment[] } = {
    durationInFrames: 900, fps, layouts, framing: [], face: { x: 0.497, y: 0.427 }, video: { src: "x.mp4", w: 3840, h: 2160 },
    speaker: { zoom: 1, minFaceTop: 447 }, hook: { text: "A hook", accent: "", from: 0, to: 97, lines: ["A hook"] },
    end: { mode: "loop", from: 900, line: "", sub: "" }, moments,
  };
  return { ...t, id: "C01", width: 1080, height: 1920, pages: [], words: [], sfx: [] } as unknown as ShortData;
}

describe("b-roll in a stack fills the whole top", () => {
  it("covers x 0 to 1080, y 0 to the speaker's window at rest, edge to edge", () => {
    expect(STACK_TOP).toEqual({ x: 0, y: 0, w: CANVAS.w, h: STACK.top });
    const s = stateAt(short(), 360);
    expect(s.broll?.rect).toEqual(STACK_TOP);
    expect(s.broll?.shots).toEqual([{ moment: "b1", opacity: 1 }]);
    expect(s.broll!.rect.y + s.broll!.rect.h).toBe(s.speaker.win.y);
    // the stage keeps running under it
    expect(s.graphics?.seg.layout).toBe("stack");
  });
  it("eases in and out with the moments' crossfade, and is gone outside its moment", () => {
    const n = Math.round(LAYOUT.momentFadeSec * fps);
    const d = short();
    const into = stateAt(d, 300 + Math.floor(n / 2))!.broll!.shots[0];
    expect(into.opacity).toBeGreaterThan(0);
    expect(into.opacity).toBeLessThan(1);
    const out = stateAt(d, 420 + Math.floor(n / 2))!.broll!.shots.find((x) => x.moment === "b1")!;
    expect(out.opacity).toBeGreaterThan(0);
    expect(out.opacity).toBeLessThan(1);
    expect(stateAt(d, 200).broll).toBeNull();
    expect(stateAt(d, 420 + n + 2).broll).toBeNull();
    expect(stateAt(short(MOMENTS.map((m) => ({ ...m, media: null }))), 360).broll).toBeNull();
  });
  it("stays above the speaker's window during the move", () => {
    const d = short([mom("b1", 90, 300, true), mom("g2", 300, 900)]);
    for (let f = 91; f < 90 + Math.round(STACK.moveSec * fps); f++) {
      const s = stateAt(d, f);
      if (!s.broll) continue;
      expect(s.broll.rect.y + s.broll.rect.h).toBeLessThanOrEqual(s.speaker.win.y + 0.01);
    }
  });
  it("passes the stack checks, with its own check that it fills the top", () => {
    const r = stackChecks(short());
    const top = r.find((x) => x.name === "stack: b-roll fills the top");
    expect(top?.pass).toBe(true);
    expect(r.every((x) => x.pass)).toBe(true);
    expect(stackChecks(short(MOMENTS.map((m) => ({ ...m, media: null })))).some((x) => x.name.includes("b-roll"))).toBe(false);
  });
  it("crops 16:9 footage for the 1080x1020 top around its focus", () => {
    const f = mediaFit({ focus: { x: 0.3, y: 0.5 }, w: 1920, h: 1080 }, { w: CANVAS.w, h: STACK.top });
    expect(f.position).not.toBe("50.00% 50.00%");
    // a stack's top keeps about 60 % of a 16:9 clip's width (mk libraries prints it)
    expect(Math.round(((1080 * CANVAS.w) / STACK.top / 1920) * 100)).toBe(60);
  });
  it("shows the shot's start, middle and end on the stills sheet, and the panel check skips it", () => {
    const k = keyFrames(short());
    expect(k.filter((x) => x.label.startsWith("b1 b-roll")).length).toBe(3);
    const o = openFrames(short());
    expect(o.some((x) => x.id === "b1")).toBe(false);
    // the drawn moment before the shot is sampled only until the shot opens
    expect(Math.max(...o.filter((x) => x.id === "g1").map((x) => x.frame))).toBeLessThan(300);
  });
});

describe("named real logos", () => {
  const look = resolveLook(NEUTRAL, null, true);
  const clip = clipFixture();
  const cut = buildCutList(clip, 30, { maxPause: 0.5, keepPause: 0.3, applySync: true });
  const words = outWords(clip, cut);
  const settings: Settings = { ...DEFAULT_SETTINGS, end: { mode: "loop", line: "", sub: "", dur: 0 } };
  const plan = (named: { name: string; file: string; source: string }[]): Plan => ({
    ...propose(clip, settings, look),
    moments: [{ id: "g1", layout: "card", from: "Taste every dish", to: "5 minutes", builds: ["5 minutes"], text: ["5 minutes"], idea: "a timer", named }],
  });
  const run = (p: Plan, exists = (f: string) => f !== "missing.svg") => derive({ clip, plan: p, cut, words, look, settings, video: { src: "s.mp4", w: 1280, h: 720 },
    publicPath: (f) => `lib/C01/${f}`, namedPath: (f) => `shorts/C01/named/${f.split("/").pop()}`, fileExists: exists });
  it("gives each named file a ready src in the studio", () => {
    const { data, problems } = run(plan([{ name: "every dish", file: "logos/example.svg", source: "the press kit" }]));
    expect(problems.filter((x) => x.kind === "named")).toEqual([]);
    expect(data.moments[0].named).toEqual([{ name: "every dish", file: "logos/example.svg", source: "the press kit", src: "shorts/C01/named/example.svg" }]);
  });
  it("keeps a missing file out of the data and stops the plan", () => {
    const r = run(plan([{ name: "every dish", file: "missing.svg", source: "x" }]));
    expect(r.data.moments[0].named).toEqual([]);
    expect(r.problems.some((x) => x.level === "error" && /named file missing/.test(x.what))).toBe(true);
  });
  it("warns when graphics.tsx never draws a named logo with <Logo>", () => {
    const d = { moments: [{ ...mom("g1", 0, 90), named: [{ name: "Example Corp", file: "a.svg", source: "s", src: "x" }] }] };
    expect(undrawnNamed("", d)).toEqual([{ id: "g1", name: "Example Corp" }]);
    expect(undrawnNamed(`<Logo name="example corp" height={88} />`, d)).toEqual([]);
    expect(undrawnNamed(`<Logo height={88} name={"Example Corp"} />`, d)).toEqual([]);
    expect(undrawnNamed(`// <Logo name="Example Corp" height={88} />`, d).length).toBe(1);
    expect(namedResult("", d)).toMatchObject({ pass: false, level: "warn" });
    expect(namedResult("", { moments: [mom("g1", 0, 90)] }).pass).toBe(true);
  });
});

describe("graphics at a moderate size", () => {
  it("finds hero type over 150 px, literal or through a constant: an error in a stack", () => {
    const src = `const HERO = 180;\nconst A = <div style={{ fontSize: HERO }} />;\nconst B = <div style={{ fontSize: 150 }} />;\nconst C = <div style={{ fontSize: 40 }} />;`;
    expect(bigTextInSource(src).map((x) => x.px)).toEqual([180]);
    expect(smallTextInSource(src)).toEqual([]);
    expect(bigTextResult(src, true, true)).toMatchObject({ pass: false, level: "error" });
    expect(bigTextResult(src, true, false)).toMatchObject({ pass: false, level: "warn" });
    expect(bigTextResult("fontSize: sizes.keyNumber", true, true).pass).toBe(true);
    expect(LIMITS.maxTextPx).toBe(150);
  });
  const W = 390, H = 308, BG: [number, number, number] = [17, 10, 44];
  const canvas = () => { const b = new Uint8Array(W * H * 3); for (let i = 0; i < W * H; i++) b.set(BG, 3 * i); return b; };
  const rect = (b: Uint8Array, x0: number, y0: number, w: number, h: number, outline = false) => {
    for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
      if (outline && x > x0 + 2 && x < x0 + w - 3 && y > y0 + 2 && y < y0 + h - 3) continue;
      b.set([140, 247, 109], 3 * (y * W + x));
    }
  };
  it("flags one solid object blown up past the caps", () => {
    const b = canvas();
    rect(b, 120, 40, 160, 170); // a 41 % x 55 % tick-and-calendar
    const found = blobsOf(b, W, H, BG);
    expect(oversizedBlobs(found).length).toBe(1);
    expect(objectResult([{ id: "agent", blobs: found }])).toMatchObject({ pass: false, level: "warn" });
  });
  it("never flags a full-width track, a bar, an outline frame or small things", () => {
    const b = canvas();
    rect(b, 10, 260, 370, 30); // a full-width track
    rect(b, 40, 20, 40, 220); // a tall thin bar
    rect(b, 120, 30, 250, 200, true); // an outline frame
    for (let k = 0; k < 4; k++) rect(b, 130 + k * 50, 120, 36, 36); // icons inside it
    const found = blobsOf(b, W, H, BG);
    expect(oversizedBlobs(found)).toEqual([]);
    expect(objectResult([{ id: "chart", blobs: found }]).pass).toBe(true);
    // a stage backdrop wider than objectBackdrop is exempt even when solid
    const c = canvas();
    rect(c, 0, 0, W, H);
    expect(oversizedBlobs(blobsOf(c, W, H, BG))).toEqual([]);
  });
});

describe("b-roll in a stack in the lint", () => {
  const look = resolveLook(NEUTRAL, null, true);
  const clip = clipFixture();
  const cut = buildCutList(clip, 30, { maxPause: 0.5, keepPause: 0.3, applySync: true });
  const words = outWords(clip, cut);
  const settings: Settings = { ...DEFAULT_SETTINGS, end: { mode: "loop", line: "", sub: "", dur: 0 } };
  it("counts the shot with the b-roll, not the drawn moments, and holds it to the b-roll length", () => {
    const p: Plan = {
      ...propose(clip, settings, look), structure: "stack", reward: "graphics",
      moments: [
        { id: "g1", layout: "stack", from: "Taste every dish", to: "5 minutes", builds: ["5 minutes"], text: ["5 minutes"], idea: "a timer" },
        { id: "b1", layout: "stack", from: "That costs", to: "a week", idea: "a till", media: { file: "till.mp4", credit: "library" } },
      ],
    };
    const r = derive({ clip, plan: p, cut, words, look, settings, video: { src: "s.mp4", w: 1920, h: 1080 }, publicPath: (f) => f, fileExists: () => true });
    const said = r.problems.map((x) => x.what).join("\n");
    expect(said).not.toMatch(/b1: lasts .* a moment needs about 3 s/);
    expect(said).not.toMatch(/graphic moments \(b-roll not counted\)/);
    expect(r.data.moments.find((m) => m.id === "b1")?.media?.src).toBe("till.mp4");
  });
});

describe("state saves from a long run", () => {
  it("keep an approval or series recorded by another command while the run went on", async () => {
    const { mergeState } = await import("../runstate");
    const start = { rounds: { A: 0 }, stills_ok: {}, series: {} } as never;
    const mem = { rounds: { A: 1 }, stills_ok: {}, series: {} } as never;
    const disk = { rounds: { A: 0 }, stills_ok: { B: { sheet: "s.jpg" } }, series: { B: { n: 2, base: 4 } } } as never;
    const out = mergeState(mem, start, disk) as unknown as Record<string, Record<string, unknown>>;
    expect(out.rounds.A).toBe(1);
    expect(out.series.B).toEqual({ n: 2, base: 4 });
    expect(out.stills_ok.B).toEqual({ sheet: "s.jpg" });
  });

  it("keep a --force recorded by another command (final during a background draft)", async () => {
    const { mergeState } = await import("../runstate");
    const f1 = { id: "C01", cmd: "draft", why: "v4", by: "Sam", note: "go", date: "d" };
    const f2 = { id: "C02", cmd: "final", why: "no review", by: "Sam", note: "ship it", date: "d" };
    const start = { rounds: {}, forced: [] } as never;
    const mem = { rounds: {}, forced: [f1] } as never;
    const disk = { rounds: {}, forced: [f2] } as never;
    const out = mergeState(mem, start, disk) as unknown as { forced: unknown[] };
    expect(out.forced).toEqual([f2, f1]);
    expect((mergeState({ ...(mem as object), forced: [f1] } as never, start, { rounds: {}, forced: [f1] } as never) as unknown as { forced: unknown[] }).forced).toEqual([f1]);
  });
});
