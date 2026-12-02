/**
 * Review gates: only the user's OK on the stills starts a new series, a series' first draft waits for that OK,
 * and the studio's scripts find their folder on Windows and in folders with spaces.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { approvalBy, approveStills, stillsGateProblem, userWords } from "../runstate";
import { SKILL } from "../util";

const touch = (f: string, t: number) => { fs.writeFileSync(f, "x"); fs.utimesSync(f, t, t); };

describe("the stills stop at draft time", () => {
  it("refuses a series' first draft until the newest sheet is approved, and lets fix rounds through", () => {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), "mk gates "));
    expect(stillsGateProblem(d, null, 0, 0)).toMatch(/no stills sheet/);
    touch(path.join(d, "sheet-v1.jpg"), 1000);
    expect(stillsGateProblem(d, null, 0, 0)).toMatch(/never approved/);
    const ok = approveStills(d, "Sam", "2026-01-01");
    expect(stillsGateProblem(d, ok, 0, 0)).toBeNull();
    touch(path.join(d, "sheet-v2.jpg"), 2000);
    expect(stillsGateProblem(d, ok, 0, 0)).toMatch(/newer than the approved/);
    // a fix round (v1 exists in this series) only warns, never refuses
    expect(stillsGateProblem(d, ok, 1, 0)).toBeNull();
    // the first draft of a rebuild series (base 3, last draft v3) waits again
    expect(stillsGateProblem(d, ok, 3, 3)).toMatch(/newer than the approved/);
  });
});

describe("stills --approved records only the user's OK", () => {
  it("needs both --by and --note, never a default", () => {
    for (const [by, note] of [[undefined, undefined], ["Sam", undefined], [undefined, "looks good"], ["  ", "ok"], ["Sam", " "], [true, "ok"]]) {
      expect(() => approvalBy(by, note)).toThrow(/--by .* --note/);
    }
    expect(approvalBy(" Sam ", " sheets look good ")).toEqual({ by: "Sam", note: "sheets look good" });
    // the same rule for every step only the user can allow: --force, and turning the stills stop off mid-run
    expect(() => userWords(undefined, "go", "final --force")).toThrow(/final --force needs the user's own words/);
    expect(() => userWords("Sam", true, "final --force")).toThrow(/--by .* --note/);
    expect(userWords("Sam", "render it anyway", "final --force")).toEqual({ by: "Sam", note: "render it anyway" });
  });

  it("starts a new series only from the stills OK, never from plan --fresh", () => {
    const cli = fs.readFileSync(path.join(SKILL, "kit", "cli.ts"), "utf8");
    const starts = cli.split("(st.series = st.series || {})").length - 1;
    expect(starts).toBe(1);
    const approve = cli.slice(cli.indexOf("function approveCmd"), cli.indexOf("function cmdStills"));
    expect(approve).toContain("(st.series = st.series || {})");
    expect(approve).toContain("approvalBy(flags.by, flags.note)");
  });
});

describe("the studio's scripts find their own folder", () => {
  it("use fileURLToPath, which keeps spaces and Windows drives", () => {
    for (const f of ["templates/studio/scripts/stills.mjs", "kit/tests/smoke.ts"]) {
      const text = fs.readFileSync(path.join(SKILL, f), "utf8");
      expect(text, f).not.toMatch(/new URL\(import\.meta\.url\)\.pathname/);
      expect(text, f).toContain("fileURLToPath(import.meta.url)");
    }
    const dir = path.join(os.tmpdir(), "My Videos", "studio");
    const url = pathToFileURL(path.join(dir, "scripts", "stills.mjs")).href;
    expect(url).toContain("%20");
    expect(path.resolve(path.dirname(fileURLToPath(url)), "..")).toBe(dir);
    expect(new URL(url).pathname).toContain("%20");
  });
});
