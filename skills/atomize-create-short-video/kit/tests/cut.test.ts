import { describe, expect, it } from "vitest";
import { audioRuns, buildCutList, outWords, syncShiftFrames, toOut } from "../cut";
import { syncCheck } from "../checks";
import { clipFixture } from "./fixture";

const opt = { maxPause: 0.5, keepPause: 0.3, applySync: true };

describe("cut list from clip.json", () => {
  const clip = clipFixture();
  const list = buildCutList(clip, 30, opt);
  it("starts each piece on its exact frame", () => {
    expect(list.spans[0].a).toBe(clip.pieces[0].start_frame);
    const p2 = list.spans.find((s) => s.before === "piece")!;
    expect(p2.a).toBe(clip.pieces[1].start_frame);
    expect(list.spans[list.spans.length - 1].b).toBe(clip.pieces[1].end_frame);
  });
  it("tightens a pause over half a second, and only that one", () => {
    const pauses = list.spans.filter((s) => s.before === "pause");
    expect(pauses.length).toBe(1);
    const total = clip.pieces.reduce((n, p) => n + p.end_frame - p.start_frame, 0);
    expect(list.frames).toBeLessThan(total);
  });
  it("applies the lip-sync shift inside its stretch only", () => {
    for (const s of list.spans) {
      const mid = (s.a + s.b) / 2 / 30;
      expect(s.shift).toBe(mid >= 8 && mid < 12 ? 2 : 0);
    }
    expect(list.syncApplied.length).toBe(1);
  });
  it("takes the shift in the short's frames whatever the footage's frame rate", () => {
    // 0.1 s of shift: 6 frames of 60 fps footage, 2.5 of 25 fps footage, always 3 frames in a 30 fps short
    for (const [footageFps, frames] of [[60, 6], [25, 2.5]] as const) {
      const c = { ...clipFixture(), fps: footageFps, sync: [{ from: 8.0, to: 12.0, shift_s: 0.1, shift_frames: frames }] };
      const l = buildCutList(c, 30, opt);
      const inside = l.spans.filter((s) => (s.a + s.b) / 2 / 30 >= 8 && (s.a + s.b) / 2 / 30 < 12);
      expect(inside.length).toBeGreaterThan(0);
      for (const s of inside) expect(s.shift).toBe(3);
      expect(syncCheck(l, c, true).pass).toBe(true);
    }
  });
  it("converts footage frames by the footage's rate when only frames are stored", () => {
    expect(syncShiftFrames({ shift_frames: 6 }, 30, 60)).toBe(3);
    expect(syncShiftFrames({ shift_frames: 5 }, 30, 25)).toBe(6);
    expect(syncShiftFrames({ shift_s: 0.1, shift_frames: 6 }, 30, 60)).toBe(3);
  });
  it("does not shift when cutting from the long video", () => {
    expect(buildCutList(clip, 30, { ...opt, applySync: false }).spans.every((s) => s.shift === 0)).toBe(true);
  });
  it("keeps the sound running across a lip-sync boundary and marks real joins", () => {
    const runs = audioRuns(list);
    expect(runs.length).toBe(list.spans.filter((s) => s.before !== "sync").length);
    expect(list.joins.length).toBe(2);
  });
  it("maps every word onto the short's timeline in order, inside the short", () => {
    const ws = outWords(clip, list);
    for (let i = 1; i < ws.length; i++) expect(ws[i].from).toBeGreaterThanOrEqual(ws[i - 1].to - 1);
    expect(ws[0].from).toBeGreaterThanOrEqual(0);
    expect(ws[ws.length - 1].to).toBeLessThanOrEqual(list.frames);
    expect(toOut(list, clip.pieces[0].cut_in)).toBe(0);
  });
});
