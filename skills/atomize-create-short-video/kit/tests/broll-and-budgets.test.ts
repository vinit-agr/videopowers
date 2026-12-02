/**
 * B-roll and budgets: b-roll framing (focus, zoom, lift, start), budgets that can be met (b-roll and the end card
 * outside the change budget, b-roll not a graphic moment, the long-short rule), a proposal grouped into one
 * graphics stretch, framing steps that fill a gap a greedy pick would leave, the library's index.json, and
 * graphics.tsx keys that no longer match the plan.
 */
import { describe, expect, it } from "vitest";
import { LIMITS } from "../../templates/studio/src/runtime/defaults";
import { budgetChanges, mediaFit } from "../../templates/studio/src/runtime/geometry";
import { NEUTRAL, resolveLook } from "../../templates/studio/src/runtime/look";
import type { Seg } from "../../templates/studio/src/runtime/types";
import { buildCutList, outWords } from "../cut";
import { changeBudget, derive, fillGap, groupMoments, Plan, propose } from "../plan";
import { layoutReport } from "../sheet";
import { graphicsKeys, graphicsMismatch } from "../studio";
import { creditLineFor, DEFAULT_SETTINGS, jsonIndexEntry, Settings } from "../workspace";
import { clipFixture, CLASSIC } from "./fixture";

const look = resolveLook(NEUTRAL, null, true);
const clip = clipFixture();
const cut = buildCutList(clip, 30, { maxPause: 0.5, keepPause: 0.3, applySync: true });
const words = outWords(clip, cut);
const settings: Settings = { ...CLASSIC, end: { mode: "loop", line: "", sub: "", dur: 0 } };
const LANDSCAPE = { w: 2560, h: 1440, duration: 6.6 };
const run = (plan: Plan, info: { w: number; h: number; duration: number } | null = LANDSCAPE) =>
  derive({ clip, plan, cut, words, look, settings, video: { src: "shorts/C01/speaker.mp4", w: 1280, h: 720 },
    publicPath: (f) => f, fileExists: () => true, mediaInfo: () => info });
const broll = (media: Record<string, unknown>): Plan => ({
  ...propose(clip, settings, look),
  moments: [{ id: "b1", layout: "broll", from: "That costs", to: "a week", idea: "a till", media: { file: "broll/till.mp4", credit: "library", ...media } }],
});
const said = (p: Plan, level: "error" | "warn") => run(p).problems.filter((x) => x.level === level).map((x) => x.what).join("\n");

describe("b-roll framing in 9:16", () => {
  it("keeps the focus point in the crop: centred where the footage allows, at the edge where it does not", () => {
    // 2560x1440 cover-fit into 1080x1920 is 3413 px wide: a 1080 px window slides across it
    expect(mediaFit({}, { w: 1080, h: 1920 })).toMatchObject({ position: "50.00% 50.00%", zoom: 1, brightness: 1 });
    const left = mediaFit({ focus: { x: 0.3, y: 0.5 }, w: 2560, h: 1440 }, { w: 1080, h: 1920 });
    expect(parseFloat(left.position)).toBeCloseTo(20.75, 1);
    expect(left.origin.startsWith("50.00%")).toBe(true);
    const edge = mediaFit({ focus: { x: 0.02, y: 0.5 }, w: 2560, h: 1440 }, { w: 1080, h: 1920 });
    expect(edge.position.startsWith("0.00%")).toBe(true);
    expect(parseFloat(edge.origin)).toBeLessThan(10);
    expect(mediaFit({ focus: { x: 0.25 } }, { w: 900, h: 680 }).position).toBe("25.00% 50.00%");
    expect(mediaFit({ zoom: 5, lift: 2 }, { w: 1080, h: 1920 })).toMatchObject({ zoom: 2, brightness: 1.5 });
  });
  it("carries focus, zoom, lift and the source size into the data", () => {
    const r = run(broll({ focus: { x: 0.3, y: 0.6 }, zoom: 1.2, lift: 0.15, start_s: 1 }));
    expect(r.data.moments[0].media).toMatchObject({ focus: { x: 0.3, y: 0.6 }, zoom: 1.2, lift: 0.15, w: 2560, h: 1440, trimBefore: 30 });
    expect(said(broll({ focus: { x: 0.3 } }), "warn")).not.toMatch(/cropped to its centre/);
    expect(run(broll({ focus: { x: 0.3 } })).data.moments[0].media!.focus).toEqual({ x: 0.3, y: 0.5 });
  });
  it("warns about a landscape shot with no focus, and stops a focus, zoom, lift or start out of range", () => {
    expect(said(broll({}), "warn")).toMatch(/cropped to its centre 32 % of the width.*media\.focus/);
    expect(said(broll({}), "error")).toBe("");
    expect(said(broll({ focus: { x: 1.4, y: 0.5 } }), "error")).toMatch(/fractions of the frame/);
    expect(said(broll({ zoom: 3 }), "error")).toMatch(/media\.zoom 3/);
    expect(said(broll({ lift: 0.6 }), "error")).toMatch(/media\.lift 0\.6/);
    expect(said(broll({ start_s: 5 }), "error")).toMatch(/clip is 6\.6 s long: start it earlier/);
    expect(said(broll({ start_s: -1 }), "error")).toMatch(/before the clip's start/);
    expect(run(broll({}), null).problems.filter((x) => x.level === "error")).toEqual([]);
  });
});

describe("budgets that can be met", () => {
  const seg = (layout: Seg["layout"], from: number, to: number, moment?: string): Seg => ({ layout, from, to, moment });
  it("count only the changes between the speaker and the graphics: no b-roll cuts, no end card", () => {
    const segs = [seg("speaker", 0, 300), seg("card", 300, 600, "g1"), seg("broll", 600, 690, "b1"), seg("speaker", 690, 1100),
      seg("broll", 1100, 1190, "b2"), seg("speaker", 1190, 1180 + 30), seg("card", 1210, 1260, "end")];
    expect(budgetChanges({ layouts: segs })).toEqual([300, 600]);
    expect(changeBudget(segs, 1260, 30)).toEqual({ changes: 2, allowed: 3, broll: 2, brollAllowed: 2 });
    expect(layoutReport({ fps: 30, layouts: segs, moments: [], framing: [], durationInFrames: 1260,
      hook: { text: "", accent: "", from: 0, to: 30, lines: [] }, end: { mode: "thumbnail", from: 1210, line: "Watch", sub: "" } }).join("\n"))
      .toMatch(/layout changes: 2 between the speaker and the graphics.*2 b-roll shot\(s\), counted on their own; the end card not counted/);
  });
  it("let a second graphics stretch through past LIMITS.longShortSec, and one more b-roll shot", () => {
    const f = Math.round((LIMITS.longShortSec + 5) * 30);
    const segs = [seg("speaker", 0, 300), seg("card", 300, 600, "g1"), seg("speaker", 600, 1000), seg("card", 1000, 1300, "g2"), seg("speaker", 1300, f)];
    expect(changeBudget(segs, f, 30)).toMatchObject({ changes: 4, allowed: 4, brollAllowed: LIMITS.brollShotsMax + 1 });
    expect(changeBudget(segs, 50 * 30, 30).allowed).toBe(3);
  });
  it("do not count b-roll as a graphic moment; b-roll has its own allowance", () => {
    const p: Plan = {
      ...propose(clip, settings, look),
      moments: [
        { id: "g1", layout: "card", from: "That costs", to: "a week", idea: "x", text: ["300 dollars"] },
        { id: "b1", layout: "broll", from: "Taste every dish", to: "5 minutes", idea: "a spoon", media: { file: "a.mp4", credit: "c", focus: { x: 0.5 } } },
        { id: "b2", layout: "broll", from: "Then you keep", to: "every guest", idea: "a hand", media: { file: "b.mp4", credit: "c", focus: { x: 0.5 } } },
        { id: "b3", layout: "broll", from: "That is all", to: "it takes", idea: "a desk", media: { file: "c.mp4", credit: "c", focus: { x: 0.5 } } },
      ],
    };
    const w = said(p, "warn");
    expect(w).not.toMatch(/graphic moments/);
    expect(w).toMatch(/3 b-roll shots: the light default is at most 2/);
  });
});

describe("the proposal groups the brief's moments into one graphics stretch", () => {
  it("picks the run with the most moments that fits LIMITS.cardMaxSec, the earliest on a tie", () => {
    const t = (t0: number, t1: number) => ({ t0, t1 });
    const spread = [t(10.6, 14), t(33.2, 37), t(52, 55)];
    expect(groupMoments(spread)).toEqual([spread[0]]);
    const close = [t(2, 5), t(5.5, 8.5), t(9, 12), t(30, 33)];
    expect(groupMoments(close)).toEqual(close.slice(0, 3));
    const late = [t(2, 5), t(20, 23), t(25, 28)];
    expect(groupMoments(late)).toEqual(late.slice(1));
    expect(groupMoments([])).toEqual([]);
  });
  it("keeps moments that belong together, back to back, in time order", () => {
    const c = clipFixture();
    c.brief!.graphic_moments = [
      { words: "That costs ... a week", idea: "a weekly bill" },
      { words: "Then you keep ... every guest", idea: "a guest kept" },
    ];
    const p = propose(c, settings, look);
    expect(p.moments.map((m) => m.id)).toEqual(["g1", "g2"]);
    expect(p.moments.map((m) => m.layout)).toEqual(["card", "card"]);
    const r = run(p);
    expect(r.data.layouts.filter((l) => l.layout === "card").length).toBe(1);
  });
});

describe("framing steps fill a gap a greedy pick would leave", () => {
  it("finds the path of sentence starts that covers the whole gap", () => {
    // greedy takes 4.0 (nearest to 0 + 4), and then nothing lies within 5 s of it; 4.8 then 9.6 covers the gap
    expect(fillGap(0, 14, [4.0, 4.8, 9.6], 2, 5, 4)).toEqual([4.8, 9.6]);
    expect(fillGap(0, 9, [3, 4, 6], 2, 5, 4)).toEqual([4]);
    // no full path: the greedy picks fill what they can
    expect(fillGap(0, 20, [4, 8], 2, 5, 4)).toEqual([4, 8]);
  });
});

describe("the library's index.json and credits", () => {
  const index = JSON.stringify({
    _schema: "clip library",
    clips: [
      { id: "c1", file: "phone-ringing-take-01.mp4", subject: "A desk phone rings in an empty office.", tags: ["desk phone", "ringing", "office"], faces: false, licence: "Owned footage" },
      { id: "c2", file: "sub/street.mp4", subject: "A quiet street.", tags: "street, night", credit: "Stock library, licence 123" },
    ],
  });
  it("reads tags, subject, credit and faces by file name", () => {
    expect(jsonIndexEntry("/lib/clips/phone-ringing-take-01.mp4", index)).toEqual({
      tags: "desk phone, ringing, office", subject: "A desk phone rings in an empty office.", credit: "Owned footage", faces: false,
    });
    expect(jsonIndexEntry("/lib/clips/sub/street.mp4", index)).toMatchObject({ tags: "street, night", credit: "Stock library, licence 123", faces: null });
    expect(jsonIndexEntry("/lib/clips/other.mp4", index)).toBeNull();
    expect(jsonIndexEntry("/lib/x.mp4", "not json")).toBeNull();
    expect(jsonIndexEntry("/lib/x.mp4", JSON.stringify({ "x.mp4": { tags: ["a", "b"] } }))).toMatchObject({ tags: "a, b" });
  });
  it("finds a file's line in a credits file kept in the workspace", () => {
    expect(creditLineFor("/shared/clips/street.mp4", "# Credits\n- street.mp4: stock library, licence 123\n")).toBe("stock library, licence 123");
    expect(creditLineFor("/shared/clips/other.mp4", "- street.mp4: x")).toBe("");
  });
});

describe("graphics.tsx keys against the plan", () => {
  const src = `// Graphics for C01. g9: not a key
import React from "react";
export const GRAPHICS: Graphics = {
  stage: ({ box }) => <div style={{ width: box.w }} />,
  g1: ({ look }) => {
    const label = "g8: a string, not a key";
    return <div>{label} don't</div>;
  },
  "side-dishes": (p) => <div>{p.frame}</div>,
  g3,
  g4(p) { return <div />; },
  /* old: g7: () => null, */
};`;
  it("reads the top-level keys only", () => {
    expect(graphicsKeys(src)).toEqual(["stage", "g1", "side-dishes", "g3", "g4"]);
    expect(graphicsKeys("export const X = 1;")).toEqual([]);
  });
  it("names drawn moments with no component and components for ids the plan no longer has", () => {
    const moments = [
      { id: "g1", layout: "card" }, { id: "g2", layout: "card" }, { id: "b1", layout: "broll", media: {} }, { id: "side-dishes", layout: "graphic" },
    ];
    expect(graphicsMismatch(graphicsKeys(src), moments)).toEqual({ missing: ["g2"], stale: ["g3", "g4"] });
  });
});
