import { describe, expect, it } from "vitest";
import { LAYOUT, LIMITS } from "../../templates/studio/src/runtime/defaults";
import { balanceResult, openFrames, openResult } from "../checks";
import { keyFrames, layoutReport } from "../sheet";
import { libraryFolders } from "../workspace";
import { occupancyOf } from "../media";
import { relPosix, toPosix } from "../util";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const fps = 30;
const moment = (id: string, from: number, to: number, builds: Record<string, number>) =>
  ({ id, layout: "card" as const, from, open: from - Math.round(LAYOUT.leadSec * fps), to, idea: "", builds, text: [], named: [], media: null });

// a 60 s short with three card moments full of builds, framing steps and a call to action
const moments = [
  moment("g1", 300, 420, { a: 320, b: 350, c: 380, d: 400 }),
  moment("g2", 700, 850, { a: 720, b: 760, c: 800, d: 830 }),
  moment("g3", 1300, 1500, { a: 1330, b: 1370, c: 1410, d: 1450, e: 1480 }),
];
const layouts = [
  { layout: "speaker" as const, from: 0, to: 288 }, { layout: "card" as const, from: 288, to: 420, moment: "g1" },
  { layout: "speaker" as const, from: 420, to: 688 }, { layout: "card" as const, from: 688, to: 850, moment: "g2" },
  { layout: "speaker" as const, from: 850, to: 1288 }, { layout: "card" as const, from: 1288, to: 1500, moment: "g3" },
  { layout: "speaker" as const, from: 1500, to: 1800 },
];
const d = {
  fps, durationInFrames: 1800, moments, layouts,
  framing: [{ at: 150, zoom: 1.06 }, { at: 560, zoom: 1 }, { at: 1000, zoom: 1.06 }, { at: 1150, zoom: 1 }],
  end: { mode: "cta" as const, from: 1722, line: "Watch the full video", sub: "" },
  hook: { text: "A hook", accent: "", from: 0, to: 270, lines: ["A hook"] },
};

describe("stills sheet", () => {
  it("covers the whole short with no cap: the late graphics, the call to action and the last frame", () => {
    const k = keyFrames(d);
    expect(k.length).toBeGreaterThan(16);
    const labels = k.map((x) => x.label);
    for (const l of ["hook", "g3 open", "g3 e", "g3 built", "call to action", "last frame"]) expect(labels).toContain(l);
    expect(k[k.length - 1].frame).toBe(1799);
    expect([...k].sort((a, b) => a.frame - b.frame)).toEqual(k);
  });
  it("takes the open frame once the first element is in, after the first word", () => {
    const open = keyFrames(d).find((x) => x.label === "g1 open")!;
    expect(open.frame).toBeGreaterThanOrEqual(moments[0].from);
  });
  it("lists every framing step, and apply prints the layout, the framing and the hook", () => {
    expect(keyFrames(d).filter((x) => x.label.startsWith("framing")).length).toBe(4);
    const rep = layoutReport(d).join("\n");
    expect(rep).toMatch(/card +9\.60-14\.00 s \(g1: panel opens 9\.60 s, first word 10\.00 s/);
    expect(rep).toMatch(/hook 0\.00-9\.00 s/);
    expect(rep).toMatch(/framing steps: 5\.00 s x1\.06/);
  });
});

describe("panel checks", () => {
  it("sample from about 0.5 s after the panel opens through the moment, once a second", () => {
    const f = openFrames(d).filter((x) => x.id === "g1");
    expect(f[0].frame).toBe(moments[0].open + Math.round(LIMITS.mainInSec * fps));
    expect(f[0].frame).toBeGreaterThan(moments[0].from);
    expect(f.length).toBeGreaterThanOrEqual(4);
    expect(f[f.length - 1].frame).toBeLessThan(moments[0].to);
  });
  it("flag an empty panel and a graphic that is small, narrow or high", () => {
    expect(openResult([{ id: "g1", frame: 301, area: 0, bottom: 0, empty: true }], fps).pass).toBe(false);
    expect(openResult([{ id: "g1", frame: 301, area: 0.3, bottom: 0.9, empty: false }], fps).pass).toBe(true);
    expect(balanceResult([{ id: "g1", area: 0.5, top: 0.15, bottom: 0.85, left: 0.15, right: 0.85, empty: false }]).pass).toBe(true);
    expect(balanceResult([{ id: "g1", area: 0.2, top: 0.1, bottom: 0.35, left: 0.2, right: 0.8, empty: false }]).pass).toBe(false);
    expect(balanceResult([{ id: "g1", area: 0.5, top: 0.15, bottom: 0.85, left: 0.3, right: 0.95, empty: false }]).pass).toBe(false);
    expect(openResult([{ id: "g1", frame: 301, area: 0.5, bottom: 0.9, empty: false, cells: 0.04 }], fps).pass).toBe(false);
  });
  it("count the cells a drawing covers", () => {
    const w = 40, h = 60, bg: [number, number, number] = [10, 10, 20];
    const buf = new Uint8Array(w * h * 3);
    for (let i = 0; i < w * h; i++) buf.set(bg, i * 3);
    // a thin title line across the top and nothing else
    for (let y = 2; y < 6; y++) for (let x = 0; x < w; x++) buf.set([255, 255, 255], (y * w + x) * 3);
    const sparse = occupancyOf(buf, w, h, bg);
    expect(sparse.share).toBeLessThanOrEqual(0.25);
    expect(sparse.bottomRow).toBe(false);
    for (let y = 20; y < 60; y++) for (let x = 0; x < w; x++) buf.set([255, 255, 255], (y * w + x) * 3);
    expect(occupancyOf(buf, w, h, bg).share).toBeGreaterThanOrEqual(0.8);
  });
});

describe("libraries file", () => {
  it("reads folders from list items, backticks and table cells, relative to the workspace first", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "mk-lib-"));
    for (const d of ["assets/sfx", "media/broll", "notes/local"]) fs.mkdirSync(path.join(root, d), { recursive: true });
    fs.mkdirSync(path.join(root, "notes"), { recursive: true });
    const file = path.join(root, "notes", "libraries.md");
    fs.writeFileSync(file, [
      "# Libraries", "", "- Sound effects: assets/sfx", "- `media/broll/` (b-roll)", "| what | folder |", "|---|---|",
      "| local | local |", "- missing/folder", "",
    ].join("\n"));
    const got = libraryFolders(file, root).map((p) => relPosix(root, p));
    expect(got).toEqual(["assets/sfx", "media/broll", "notes/local"]);
    // Windows separators become "/" in every stored or printed relative path
    expect(toPosix("assets\\sfx\\hit.wav", "\\")).toBe("assets/sfx/hit.wav");
    expect(libraryFolders(path.join(root, "media"), root)).toEqual([path.join(root, "media")]);
    fs.rmSync(root, { recursive: true, force: true });
  });
});

import { solidShareOf } from "../media";
import { nextStillsTag } from "../sheet";

describe("panel check, main element", () => {
  const w = 200, h = 160, bg: [number, number, number] = [10, 10, 20];
  const blank = () => { const b = new Uint8Array(w * h * 3); for (let i = 0; i < w * h; i++) b.set(bg, i * 3); return b; };
  const rect = (b: Uint8Array, x0: number, y0: number, x1: number, y1: number) => {
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) b.set([240, 240, 240], (y * w + x) * 3);
  };
  it("sees a title and an axis as no main element, and a bar as one", () => {
    const b = blank();
    // a title: rows of thin strokes; an axis: two 2 px lines; tick labels
    for (let x = 10; x < 190; x += 6) rect(b, x, 8, x + 3, 22);
    rect(b, 20, 40, 22, 150); rect(b, 20, 148, 190, 150);
    for (let y = 50; y < 140; y += 20) rect(b, 4, y, 16, y + 3);
    expect(solidShareOf(b, w, h, bg, 3)).toBeLessThan(LIMITS.openSolid);
    rect(b, 40, 90, 120, 146);
    expect(solidShareOf(b, w, h, bg, 3)).toBeGreaterThan(LIMITS.openSolid);
  });
  it("fails a sampled frame that shows only labels or lines", () => {
    const r = openResult([{ id: "g2", frame: 666, area: 0.5, bottom: 0.9, empty: false, cells: 0.4, solid: 0.0005 }], fps);
    expect(r.pass).toBe(false);
    expect(r.detail).toMatch(/only labels or lines/);
    expect(openResult([{ id: "g2", frame: 666, area: 0.5, bottom: 0.9, empty: false, cells: 0.4, solid: 0.05 }], fps).pass).toBe(true);
  });
});

describe("stills versions", () => {
  it("counts the stills version up when no tag is given", () => {
    expect(nextStillsTag([])).toBe("v1");
    expect(nextStillsTag(["sheet-v1.jpg", "v1", "sheet-C04-build.jpg"])).toBe("v2");
    expect(nextStillsTag(["sheet-v1.jpg", "sheet-v3.jpg", "v2"])).toBe("v4");
  });
});
