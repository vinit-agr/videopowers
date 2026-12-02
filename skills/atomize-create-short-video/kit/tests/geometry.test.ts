import { describe, expect, it } from "vitest";
import { CANVAS, CAPTIONS, GRAPHIC_SIZES, LAYOUT, SAFE } from "../../templates/studio/src/runtime/defaults";
import {
  activeWord, bottom, captionRect, CARD, cardPlacement, faceBox, GRAPHIC, hookRect, inside, intersects, PANEL, SAFE_RECT, speakerPlacement,
  speakerZoomFor, stateAt, Timing,
} from "../../templates/studio/src/runtime/geometry";

const src = { w: 1280, h: 720 };
const face = { x: 0.5, y: 0.42 };

function timing(layouts: Timing["layouts"], over: Partial<Timing> = {}): Timing {
  return {
    durationInFrames: 600, fps: 30, layouts, framing: [], face, video: { src: "x.mp4", ...src },
    speaker: { zoom: 1, minFaceTop: 420 }, hook: { text: "A hook", accent: "", from: 0, to: 90, lines: ["A hook"] },
    end: { mode: "loop", from: 600, line: "", sub: "" }, ...over,
  };
}

describe("safe box", () => {
  it("is the centred 900x1400 box from y 260 to 1660", () => {
    expect(SAFE).toEqual({ x: 90, y: 260, w: 900, h: 1400 });
    expect(SAFE.x + SAFE.w / 2).toBe(CANVAS.w / 2);
    expect(bottom(SAFE_RECT)).toBe(1660);
  });
  it("holds the panel, the card and the full graphic, which never overlap each other", () => {
    for (const r of [PANEL, CARD, GRAPHIC]) expect(inside(r, SAFE_RECT)).toBe(true);
    expect(intersects(PANEL, CARD)).toBe(false);
  });
});

describe("card layout geometry", () => {
  it("fills the safe box: the panel from the top to y 940, the card directly below to the bottom, no empty band", () => {
    expect(PANEL).toEqual({ x: 90, y: 260, w: 900, h: 680 });
    expect(CARD).toEqual({ x: 90, y: 956, w: 900, h: 704 });
    expect(CARD.y - bottom(PANEL)).toBe(LAYOUT.gap);
    expect(LAYOUT.gap).toBeLessThanOrEqual(24);
    expect(bottom(CARD)).toBe(bottom(SAFE_RECT));
    expect(PANEL.h + LAYOUT.gap + CARD.h).toBe(SAFE.h);
    for (const r of [PANEL, CARD]) expect([r.x, r.w]).toEqual([SAFE.x, SAFE.w]);
  });
  it("gives the card a large share of the box, the face high in it and the captions in its lower part", () => {
    expect(CARD.h).toBeGreaterThanOrEqual(600);
    const p = cardPlacement(src, face);
    const fb = faceBox(p, src, face);
    expect(fb.y).toBeGreaterThanOrEqual(CARD.y);
    expect(fb.y + fb.h / 2).toBeLessThan(CARD.y + CARD.h * 0.45);
    const t = timing([{ layout: "card", from: 0, to: 600, moment: "g1" }]);
    const r = captionRect(stateAt(t, 100), 600);
    expect(r.y).toBeGreaterThan(CARD.y + CARD.h * 0.55);
    expect(inside(r, CARD)).toBe(true);
  });
  it("sizes graphics moderately, on one scale, with margins of at least 60 px inside the panel", () => {
    expect(GRAPHIC_SIZES.keyNumber).toBeGreaterThanOrEqual(110);
    expect(GRAPHIC_SIZES.keyNumber).toBeLessThanOrEqual(130);
    expect(GRAPHIC_SIZES.label).toBeGreaterThanOrEqual(36);
    expect(GRAPHIC_SIZES.label).toBeLessThanOrEqual(44);
    expect(GRAPHIC_SIZES.icon).toBeGreaterThanOrEqual(96);
    expect(GRAPHIC_SIZES.icon).toBeLessThanOrEqual(120);
    expect(LAYOUT.slotPad).toBeGreaterThanOrEqual(60);
    expect(GRAPHIC_SIZES.margin).toBe(LAYOUT.slotPad);
    for (const v of [GRAPHIC_SIZES.keyNumber, GRAPHIC_SIZES.number, GRAPHIC_SIZES.heading, GRAPHIC_SIZES.label, GRAPHIC_SIZES.icon, GRAPHIC_SIZES.gap]) {
      expect(v % GRAPHIC_SIZES.unit).toBe(0);
    }
  });
});

describe("speaker framing", () => {
  it("keeps the face below the hook, zooming only as much as needed", () => {
    const hr = hookRect(2, 64, true);
    const minTop = bottom(hr) + 24;
    const highFace = { x: 0.5, y: 0.35 };
    const z = speakerZoomFor(src, highFace, minTop);
    expect(z).toBeGreaterThanOrEqual(1);
    expect(z).toBeLessThanOrEqual(LAYOUT.maxSpeakerZoom);
    const fb = faceBox(speakerPlacement(src, highFace, z, minTop), src, highFace);
    expect(fb.y).toBeGreaterThanOrEqual(minTop - 1);
    expect(speakerZoomFor(src, face, minTop)).toBe(1);
  });
  it("caps the zoom for a face too high to clear the hook, so the face check fails instead of a huge zoom", () => {
    const hr = hookRect(2, 64, true);
    const minTop = bottom(hr) + 24;
    const top = { x: 0.5, y: 0.22 };
    const z = speakerZoomFor(src, top, minTop);
    expect(z).toBe(LAYOUT.maxSpeakerZoom);
    expect(intersects(faceBox(speakerPlacement(src, top, z, minTop), src, top), hr)).toBe(true);
  });
  it("puts the face high in the card and the footage covers the card", () => {
    const p = cardPlacement(src, face);
    const fb = faceBox(p, src, face);
    expect(fb.y + fb.h / 2).toBeLessThan(CARD.y + CARD.h / 2);
    expect(p.x).toBeLessThanOrEqual(CARD.x);
    expect(p.y).toBeLessThanOrEqual(CARD.y);
    expect(p.x + src.w * p.scale).toBeGreaterThanOrEqual(CARD.x + CARD.w);
    expect(p.y + src.h * p.scale).toBeGreaterThanOrEqual(CARD.y + CARD.h);
  });
});

describe("layout changes", () => {
  const t = timing([
    { layout: "speaker", from: 0, to: 100 },
    { layout: "card", from: 100, to: 300, moment: "g1" },
    { layout: "speaker", from: 300, to: 600 },
  ]);
  it("are clean cuts: the speaker never shrinks, grows or glides between layouts", () => {
    expect(stateAt(t, 99).speaker.win).toEqual({ x: 0, y: 0, w: CANVAS.w, h: CANVAS.h });
    for (let f = 100; f < 300; f++) {
      const s = stateAt(t, f);
      expect(s.speaker.win).toEqual(CARD);
      expect(s.panel!.rect).toEqual(PANEL);
      expect(s.panel!.opacity).toBe(1);
      expect(s.fade).toBeNull();
    }
    expect(stateAt(t, 300).speaker.win).toEqual({ x: 0, y: 0, w: CANVAS.w, h: CANVAS.h });
    expect(stateAt(t, 300).panel).toBeNull();
  });
  it("crossfade whole frames when the style asks, still without moving the speaker", () => {
    const x = { ...t, change: { crossfade: 6 } };
    const s = stateAt(x, 102);
    expect(s.speaker.win).toEqual(CARD);
    expect(s.fade!.speaker.win).toEqual({ x: 0, y: 0, w: CANVAS.w, h: CANVAS.h });
    expect(s.fade!.k).toBeGreaterThan(0);
    expect(s.fade!.k).toBeLessThan(1);
    expect(stateAt(x, 106).fade).toBeNull();
  });
  it("never put a visible panel over the face on any frame", () => {
    for (let f = 0; f < 600; f++) {
      const s = stateAt(t, f);
      if (s.panel && s.panel.opacity > 0 && s.face) expect(intersects(s.panel.rect, s.face)).toBe(false);
    }
  });
  it("hide the speaker under full-screen b-roll and keep the captions in place", () => {
    const b = timing([{ layout: "speaker", from: 0, to: 100 }, { layout: "broll", from: 100, to: 190, moment: "b1" }, { layout: "speaker", from: 190, to: 600 }]);
    const s = stateAt(b, 120);
    expect(s.speaker.visible).toBe(false);
    expect(s.panel!.rect).toEqual({ x: 0, y: 0, w: CANVAS.w, h: CANVAS.h });
    expect(s.caption.cy).toBe(stateAt(b, 10).caption.cy);
  });
});

describe("captions", () => {
  it("have one fixed place: the same y and centre in every layout, on every frame", () => {
    const t = timing([
      { layout: "speaker", from: 0, to: 100 }, { layout: "card", from: 100, to: 200, moment: "g1" },
      { layout: "graphic", from: 200, to: 300, moment: "g2" }, { layout: "broll", from: 300, to: 380, moment: "b1" },
      { layout: "speaker", from: 380, to: 600 },
    ], { framing: [{ at: 450, zoom: 1.06 }] });
    const ys = new Set<number>(), xs = new Set<number>();
    for (let f = 0; f < 600; f++) {
      const r = captionRect(stateAt(t, f), 500);
      ys.add(r.y);
      xs.add(r.x + r.w / 2);
    }
    expect([...ys]).toEqual([CAPTIONS.y - (CAPTIONS.size * CAPTIONS.lineHeight) / 2]);
    expect([...xs]).toEqual([CANVAS.w / 2]);
  });
  it("sit in the band in the lower part of the safe box, never on the face in either layout", () => {
    const t = timing([{ layout: "speaker", from: 0, to: 100 }, { layout: "card", from: 100, to: 600, moment: "g1" }]);
    for (const f of [10, 200]) {
      const s = stateAt(t, f);
      const r = captionRect(s, 800, CAPTIONS.size);
      expect(r.y).toBeGreaterThanOrEqual(CAPTIONS.band.top);
      expect(r.y + r.h).toBeLessThanOrEqual(CAPTIONS.band.bottom);
      expect(inside(r, SAFE_RECT)).toBe(true);
      expect(intersects(r, s.face!)).toBe(false);
    }
  });
  it("stay clear of a full-screen graphic's panel", () => {
    const t = timing([{ layout: "graphic", from: 0, to: 600, moment: "g1" }]);
    expect(intersects(captionRect(stateAt(t, 10), 800), GRAPHIC)).toBe(false);
  });
  it("light the word being spoken until the next one starts", () => {
    const ws = [{ from: 10 }, { from: 20 }, { from: 30 }];
    expect(activeWord(ws, 5)).toBe(-1);
    expect(activeWord(ws, 10)).toBe(0);
    expect(activeWord(ws, 25)).toBe(1);
    expect(activeWord(ws, 99)).toBe(2);
  });
});
