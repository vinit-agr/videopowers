/**
 * Which run a command acts on, whether a background draft is still going, the H.264 encoder order and finding Python.
 */
import { describe, expect, it } from "vitest";
import { encoderArgs, pickEncoder } from "../media";
import { pickRun, runIsLive } from "../runstate";
import { findPython } from "../util";

describe("picking the run", () => {
  it("acts on the real run when both exist and no --test is given, and says a test run exists", () => {
    const r = pickRun(undefined, true, true);
    expect(r.test).toBe(false);
    expect(r.note).toMatch(/--test/);
  });
  it("keeps --test on the test run, and finds a lone test run without it", () => {
    expect(pickRun(true, true, true)).toEqual({ test: true });
    expect(pickRun(undefined, false, true)).toEqual({ test: true });
    expect(pickRun(undefined, true, false)).toEqual({ test: false });
    expect(pickRun(true, true, false).test).toBeNull();
    expect(pickRun(undefined, false, false).test).toBeNull();
  });
});

describe("a background draft run", () => {
  it("is live while its pid is alive and its log has not finished", () => {
    expect(runIsLive(42, "draft run started\nC01: draft v1 -> x\n", () => true)).toBe(true);
    expect(runIsLive(42, "draft run started\ndraft run finished 2026-01-01T00:00:00Z\n", () => true)).toBe(false);
    expect(runIsLive(42, "draft run started\ndraft run finished with an error 2026-01-01T00:00:00Z\n", () => true)).toBe(false);
    expect(runIsLive(42, "draft run started\n", () => false)).toBe(false);
    expect(runIsLive(NaN, "", () => true)).toBe(false);
  });
});

describe("the H.264 encoder", () => {
  it("prefers libx264, then the hardware encoders, then libopenh264, and never another codec", () => {
    expect(pickEncoder(new Set(["libx264", "h264_nvenc"]))).toBe("libx264");
    expect(pickEncoder(new Set(["libopenh264", "h264_nvenc"]))).toBe("h264_nvenc");
    expect(pickEncoder(new Set(["libopenh264", "h264_qsv"]))).toBe("h264_qsv");
    expect(pickEncoder(new Set(["libopenh264"]))).toBe("libopenh264");
    expect(pickEncoder(new Set(["mpeg4", "h264_vaapi"]))).toBeNull();
  });
  it("gives each encoder arguments it can run with", () => {
    expect(encoderArgs("libx264", "master")).toContain("-crf");
    expect(encoderArgs("h264_qsv", "draft")).toEqual(["-c:v", "h264_qsv", "-b:v", "6M", "-pix_fmt", "nv12"]);
    expect(encoderArgs("h264_nvenc", "draft")).toContain("yuv420p");
    expect(encoderArgs("libopenh264", "sheet")).toEqual(["-c:v", "libopenh264", "-b:v", "2M", "-pix_fmt", "yuv420p"]);
  });
});

describe("finding Python", () => {
  it("tries python3, then python, and says when there is none", () => {
    expect(findPython(undefined, (c) => c === "python3")).toBe("python3");
    expect(findPython(undefined, (c) => c === "python")).toBe("python");
    expect(findPython(undefined, () => false)).toBeNull();
  });
});

describe("a style package's Remotion version", () => {
  it("names each remotion package whose version differs from the studio's", async () => {
    const { remotionDiff } = await import("../style");
    const studio = { remotion: "4.0.450", "@remotion/google-fonts": "4.0.450", react: "19.2.4" };
    expect(remotionDiff({ remotion: "^4.0.450", "@remotion/google-fonts": "4.0.450", react: "18.3.1" }, studio)).toEqual([]);
    expect(remotionDiff({ "@remotion/google-fonts": "4.0.535" }, studio)).toEqual(["@remotion/google-fonts 4.0.535, the studio has 4.0.450"]);
  });
});
