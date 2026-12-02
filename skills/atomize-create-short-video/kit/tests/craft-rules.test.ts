/**
 * The craft rules: clean layout changes and one graphics stretch, one fixed caption place, karaoke captions, a
 * moderate size scale and the balance check, carry-over between moments, full-screen b-roll, render quality,
 * clipped text, one stills version per round, and a user-approved fix after the fix rounds.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { CANVAS, CAPTIONS, DRAFT_SCALE, LAYOUT, LIMITS, RENDER } from "../../templates/studio/src/runtime/defaults";
import { momentOn, stateAt, stretchMoments } from "../../templates/studio/src/runtime/geometry";
import { CAPTION_WHITE, NEUTRAL, resolveLook } from "../../templates/studio/src/runtime/look";
import type { Moment } from "../../templates/studio/src/runtime/types";
import { calm, countTo, morph } from "../../templates/studio/src/runtime/motion";
import { balanceResult, geometryChecks, openFrames } from "../checks";
import { buildCutList, keyBefore, outWords, pictureFilter } from "../cut";
import { edgesTouchedOf } from "../media";
import { changeBudget, derive, layoutTimeline, momentOpens, Plan, propose } from "../plan";
import { carrySheets, forgetCarried, keyFrames, layoutReport, sheetMadeMs } from "../sheet";
import { renderArgs } from "../studio";
import { DEFAULT_SETTINGS, Settings, tagsFor } from "../workspace";
import { clipFixture, CLASSIC } from "./fixture";

const karaoke = resolveLook(NEUTRAL, null, true);
const clip = clipFixture();
const cut = buildCutList(clip, 30, { maxPause: 0.5, keepPause: 0.3, applySync: true });
const words = outWords(clip, cut);
const settings: Settings = { ...CLASSIC, end: { mode: "loop", line: "", sub: "", dur: 0 } };
const run = (plan: Plan, look = karaoke, extra: Record<string, unknown> = {}) =>
  derive({ clip, plan, cut, words, look, settings, video: { src: "shorts/C01/speaker.mp4", w: 1280, h: 720 },
    publicPath: (f) => f, fileExists: () => true, ...extra });
const base = (): Plan => ({
  ...propose(clip, settings, karaoke),
  moments: [{ id: "g1", layout: "card", from: "Taste every dish", to: "5 minutes", builds: ["5 minutes"], text: ["5 minutes"], idea: "a timer" }],
});
const errors = (p: Plan) => run(p).problems.filter((x) => x.level === "error").map((x) => x.what).join("\n");
const mo = (id: string, from: number, to: number, layout: "card" | "graphic" | "broll" = "card") =>
  ({ id, layout, from, to, idea: "", builds: {}, text: [], named: [], media: null }) as Moment;

describe("captions: white, the spoken word lit, one fixed place", () => {
  it("default to white text with the style's highlight colour on the word being spoken", () => {
    expect(karaoke.captions.mode).toBe("karaoke");
    expect(karaoke.captions.color).toBe(CAPTION_WHITE);
    expect(karaoke.captions.active).toBe(NEUTRAL.highlight);
    const styled = resolveLook(NEUTRAL, { highlight: { good: "#00ff88" } });
    expect(styled.captions.active).toBe("#00ff88");
    expect(resolveLook(NEUTRAL, { captions: { active: "#123456", color: "#eeeeee" } }).captions).toMatchObject({ active: "#123456", color: "#eeeeee" });
  });
  it("colour no keyword by default: the proposal has no highlights and a plan's are not drawn", () => {
    expect(propose(clip, settings, karaoke).highlights).toEqual([]);
    const p = base();
    p.highlights = [{ words: "every guest", tone: "good" }];
    const r = run(p);
    expect(r.data.pages.every((pg) => pg.words.every((w) => w.tone === null))).toBe(true);
    expect(r.problems.some((x) => x.level === "warn" && /karaoke/.test(x.what))).toBe(true);
  });
  it("keep the keyword colours when the style asks for keywords", () => {
    const kw = resolveLook(NEUTRAL, { captions: { mode: "keywords" } }, true);
    const p = base();
    p.highlights = [{ words: "every guest", tone: "good" }];
    expect(run(p, kw).data.pages.some((pg) => pg.words.some((w) => w.tone === "good"))).toBe(true);
  });
  it("sit at the same y in every layout of a planned short, and the check says so", () => {
    const r = run(base());
    const ys = new Set(Array.from({ length: r.data.durationInFrames }, (_, f) => stateAt(r.data, f).caption.cy));
    expect([...ys]).toEqual([CAPTIONS.y]);
    expect(geometryChecks(r.data, karaoke, 1).find((g) => g.name === "captions in one place")?.pass).toBe(true);
  });
});

describe("layout changes: clean cuts, few of them, one graphics stretch", () => {
  it("cut to the card LAYOUT.leadSec before the first word, with no animated move", () => {
    const r = run(base());
    const m = r.data.moments[0];
    expect(m.open).toBe(m.from - Math.round(LAYOUT.leadSec * 30));
    expect(r.data.change).toEqual({ crossfade: 0 });
    expect(run(base(), resolveLook(NEUTRAL, { layoutChange: "crossfade" })).data.change!.crossfade).toBe(Math.round(LAYOUT.crossfadeSec * 30));
  });
  it("group card moments a few seconds apart into one stretch where the speaker card stays put", () => {
    const ms = [mo("g1", 100, 200), mo("g2", 290, 400), mo("g3", 480, 560)];
    const segs = layoutTimeline(ms, 900, 30);
    expect(segs.map((s) => s.layout)).toEqual(["speaker", "card", "speaker"]);
    expect(segs[1]).toMatchObject({ from: 88, to: 560 });
    momentOpens(ms, segs, 30);
    expect(ms.map((m) => m.open)).toEqual([88, 278, 468]);
    expect(changeBudget(segs, 900, 30)).toMatchObject({ changes: 2, allowed: 2 });
  });
  it("move the speaker stretch's cursor past a merged stretch (no overlapping segments)", () => {
    const segs = layoutTimeline([mo("g1", 100, 200), mo("g2", 230, 500), mo("g3", 700, 760, "graphic")], 900, 30);
    for (let i = 1; i < segs.length; i++) expect(segs[i].from).toBe(segs[i - 1].to);
  });
  it("warn past about 2 layout changes per 30 s", () => {
    const segs = layoutTimeline([mo("g1", 100, 200), mo("g2", 400, 500), mo("g3", 700, 800)], 900, 30);
    const b = changeBudget(segs, 900, 30);
    expect(b.changes).toBe(6);
    expect(b.changes).toBeGreaterThan(b.allowed);
    const p = base();
    p.moments = [
      { id: "g1", layout: "card", from: "That costs", to: "a week", idea: "x", text: ["300 dollars"] },
      { id: "g2", layout: "graphic", from: "Then you keep", to: "every guest", idea: "y", text: [] },
    ];
    expect(run(p).problems.some((x) => x.level === "warn" && /layout changes in .* about 2 per 30 s/.test(x.what))).toBe(true);
    expect(run(base()).problems.some((x) => /layout changes in/.test(x.what))).toBe(false);
  });
  it("let back-to-back moments share a stretch without an overlap error", () => {
    const p = base();
    p.moments = [
      { id: "g1", layout: "card", from: "That costs", to: "a week", idea: "x", text: ["300 dollars"] },
      { id: "g2", layout: "card", from: "Taste every dish", to: "5 minutes", idea: "y", text: ["5 minutes"] },
    ];
    expect(errors(p)).toBe("");
    const d = run(p).data;
    expect(d.layouts.filter((l) => l.layout === "card").length).toBe(1);
    expect(d.moments[0].to).toBeLessThanOrEqual(d.moments[1].from);
  });
  it("show a moment until the next one opens and crossfade them, so the panel is never empty between", () => {
    const ms = [mo("g1", 100, 150), mo("g2", 250, 400)];
    const segs = layoutTimeline(ms, 600, 30);
    momentOpens(ms, segs, 30);
    const list = stretchMoments(ms, segs[1]);
    expect(momentOn(list, 200, 9).cur!.id).toBe("g1");
    const x = momentOn(list, 240, 9);
    expect(x.cur!.id).toBe("g2");
    expect(x.prev!.id).toBe("g1");
    expect(x.k).toBeGreaterThan(0);
    expect(momentOn(list, 300, 9)).toMatchObject({ prev: null, k: 1 });
    // the panel-never-empty check samples the gap between them too
    const frames = openFrames({ fps: 30, moments: ms, layouts: segs });
    expect(frames.some((f) => f.id === "g1" && f.frame > 150 && f.frame < 238)).toBe(true);
    // the stills sheet takes g1 built just before g2 opens, and apply prints the crossfade
    expect(keyFrames({ fps: 30, moments: ms, layouts: segs, framing: [], end: { mode: "loop", from: 600, line: "", sub: "" }, durationInFrames: 600 })
      .find((k) => k.label === "g1 built")!.frame).toBe(238 - 15);
    expect(layoutReport({ fps: 30, moments: ms, layouts: segs, framing: [], end: { mode: "loop", from: 600, line: "", sub: "" }, durationInFrames: 600,
      hook: { text: "", accent: "", from: 0, to: 60, lines: [] } }).join("\n")).toMatch(/g2 crossfades in 7\.93 s/);
  });
});

describe("full-screen b-roll", () => {
  const broll = (to: string, extra: Partial<Plan["moments"][number]> = {}): Plan => ({
    ...base(),
    moments: [{ id: "b1", layout: "broll", from: "That costs", to, idea: "a cash register", media: { file: "broll/register.mp4", credit: "library" }, ...extra }],
  });
  it("is a layout of its own: the speaker hidden, the voice and the captions on", () => {
    const r = run(broll("a week"));
    expect(errors(broll("a week"))).toBe("");
    const seg = r.data.layouts.find((l) => l.layout === "broll")!;
    const s = stateAt(r.data, seg.from + 5);
    expect(s.speaker.visible).toBe(false);
    expect(s.caption.cy).toBe(CAPTIONS.y);
    expect(geometryChecks(r.data, karaoke, 1).find((g) => g.name.startsWith("no empty moments"))?.pass).toBe(true);
  });
  it("needs its footage and a credit, and a generated clip needs the user's OK on the cost", () => {
    expect(errors(broll("a week", { media: null }))).toMatch(/needs its footage/);
    expect(errors(broll("a week", { media: { file: "x.mp4", credit: "" } }))).toMatch(/no credit/);
    expect(errors(broll("a week", { media: { file: "x.mp4", credit: "made with a video service", generated: { service: "svc", prompt: "a till", approved_by: "" } } }))).toMatch(/OK on the cost/);
  });
  it("never covers more than about 30 % of the short", () => {
    expect(errors(broll("every dish within 5 minutes"))).toMatch(/b-roll covers .* at most about 30 %/);
  });
});

describe("graphics: balanced, never clipped", () => {
  const good = { id: "g1", area: 0.5, top: 0.15, bottom: 0.85, left: 0.15, right: 0.85, empty: false };
  it("pass a calm, centred composition and fail an empty, crowded or off-centre one", () => {
    expect(balanceResult([good]).pass).toBe(true);
    expect(balanceResult([{ ...good, area: 0.2 }]).detail).toMatch(/too empty/);
    expect(balanceResult([{ ...good, area: 0.85, top: 0, bottom: 1, left: 0, right: 1 }]).detail).toMatch(/crowded/);
    expect(balanceResult([{ ...good, left: 0.4, right: 1 }]).detail).toMatch(/off centre across/);
    expect(balanceResult([{ ...good, empty: true }]).detail).toMatch(/nothing drawn/);
  });
  it("fail text cut off at the box's edge", () => {
    expect(balanceResult([{ ...good, clipped: ["right"] }]).detail).toMatch(/cut off at the right edge/);
    const w = 40, h = 30, bg: [number, number, number] = [0, 0, 0];
    const buf = new Uint8Array(w * h * 3);
    const ink = (x: number, y: number) => buf.set([255, 255, 255], (y * w + x) * 3);
    for (let y = 10; y < 20; y++) for (let x = 10; x < 30; x++) ink(x, y);
    expect(edgesTouchedOf(buf, w, h, bg)).toEqual([]);
    for (let y = 10; y < 20; y++) for (let x = 30; x < 40; x++) ink(x, y);
    expect(edgesTouchedOf(buf, w, h, bg)).toEqual(["right"]);
  });
  it("move calmly: no overshoot, numbers count, values morph", () => {
    for (let t = -0.5; t <= 1.5; t += 0.05) {
      expect(calm(t)).toBeGreaterThanOrEqual(0);
      expect(calm(t)).toBeLessThanOrEqual(1);
    }
    expect(morph(10, 30, 0.5)).toBe(20);
    expect(countTo(0, 38, 1)).toBe("38");
    expect(countTo(2.3, 5, 0, 1)).toBe("2.3");
  });
});

describe("render quality", () => {
  it("drafts at 720x1280, finals one high-quality encode from source", () => {
    expect(Math.round(CANVAS.w * DRAFT_SCALE)).toBe(720);
    expect(Math.round(CANVAS.h * DRAFT_SCALE)).toBe(1280);
    const f = renderArgs("C01", "/o/f.mp4", "final", { source: true }).join(" ");
    expect(f).toContain("--scale=1 ");
    expect(f).toContain(`--crf=${RENDER.final.crf}`);
    expect(f).toContain("--image-format=png");
    expect(f).toContain('"source":true');
    expect(RENDER.final.crf).toBeLessThanOrEqual(16);
    expect(renderArgs("C01", "/o/d.mp4", "draft").join(" ")).toMatch(/--jpeg-quality=\d+/);
  });
  it("scales with lanczos and sharpens lightly only a picture that will be upscaled", () => {
    expect(pictureFilter(2160)).toMatch(/flags=lanczos/);
    expect(pictureFilter(2160)).not.toMatch(/unsharp/);
    expect(pictureFilter(1080)).toMatch(/unsharp/);
  });
  it("maps every span of the short to its place in the source footage for the final", () => {
    const r = run(base(), karaoke, { source: { src: "shorts/C01/source.mp4", start: 0.5, w: 3840, h: 2160 } });
    expect(r.data.source!.spans.length).toBe(cut.spans.length);
    const s = cut.spans[0];
    expect(r.data.source!.spans[0]).toEqual({ out: s.out, frames: s.b - s.a, at: (s.a + s.shift) / 30 - 0.5 });
    expect(keyBefore([0, 2, 4, 6], 5.2)).toBe(4);
    expect(keyBefore([0, 2, 4], 4)).toBe(4);
    expect(run(base()).data.source).toBeNull();
  });
});

describe("libraries", () => {
  it("read a clip's tags from its tags file or the folder's index", () => {
    expect(tagsFor("/lib/broll/register.mp4", "cash, till, shop\n", null)).toBe("cash, till, shop");
    expect(tagsFor("/lib/broll/register.mp4", null, "# Index\n- register.mp4: cash till, shop counter\n- phone.mp4: ringing phone\n")).toBe("cash till, shop counter");
    expect(tagsFor("/lib/broll/register.mp4", null, "| register.mp4 | cash, till |")).toBe("cash, till");
    expect(tagsFor("/lib/broll/other.mp4", null, "- register.mp4: cash")).toBe("");
  });
});

describe("one stills version per round", () => {
  it("carries the other shorts' newest sheet to the new version", () => {
    const mk = fs.mkdtempSync(path.join(os.tmpdir(), "carry-"));
    for (const id of ["C04", "C07", "C12"]) {
      fs.mkdirSync(path.join(mk, id, "stills"), { recursive: true });
      for (const v of [8, 9]) fs.writeFileSync(path.join(mk, id, "stills", `sheet-v${v}.jpg`), `${id} v${v}`);
    }
    const got = carrySheets(mk, ["C04", "C07"], "v10");
    expect(got).toEqual([{ id: "C04", from: "sheet-v9.jpg" }, { id: "C07", from: "sheet-v9.jpg" }]);
    expect(fs.readFileSync(path.join(mk, "C04", "stills", "sheet-v10.jpg"), "utf8")).toBe("C04 v9");
    expect(carrySheets(mk, ["C04"], "v10")).toEqual([]);
    expect(carrySheets(mk, ["C12"], "C12-build")).toEqual([]);
    // a carried copy is not new stills: it dates from its source, through a chain of carries too
    const dir = path.join(mk, "C04", "stills");
    const old = new Date("2020-01-01T00:00:00Z");
    fs.utimesSync(path.join(dir, "sheet-v9.jpg"), old, old);
    carrySheets(mk, ["C04"], "v11");
    expect(sheetMadeMs(dir, "sheet-v11.jpg")).toBe(old.getTime());
    expect(sheetMadeMs(dir, "sheet-v10.jpg")).toBe(old.getTime());
    expect(sheetMadeMs(dir, "sheet-v8.jpg")).toBe(fs.statSync(path.join(dir, "sheet-v8.jpg")).mtimeMs);
    expect(sheetMadeMs(dir, "missing.jpg")).toBe(0);
    // rendered for real under a carried name: its own time again
    forgetCarried(dir, "sheet-v11.jpg");
    expect(sheetMadeMs(dir, "sheet-v11.jpg")).toBe(fs.statSync(path.join(dir, "sheet-v11.jpg")).mtimeMs);
    fs.rmSync(mk, { recursive: true, force: true });
  });
});
