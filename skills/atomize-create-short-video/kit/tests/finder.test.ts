import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { checkApproval, parseIndex } from "../finder";
import { findWorkspace, loadSettings, workspaceKeys } from "../workspace";
import { writeFixture } from "./fixture";

describe("index approval", () => {
  it("reads picks, backups and the approval line", () => {
    const i = parseIndex("# x\n\npicks: C04, C07, B1\nbackups: B2\napproved: user 2026-11-29\n");
    expect(i.picks).toEqual(["C04", "C07", "B1"]);
    expect(i.backups).toEqual(["B2"]);
    expect(i.approved).toEqual({ by: "user", date: "2026-11-29" });
  });
  it("refuses without an approved: line", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "mk-index-"));
    const { sh } = writeFixture(root, false);
    expect(checkApproval(sh).ok).toBe(true);
    fs.writeFileSync(path.join(sh, "index.md"), "picks: C01\nbackups: \n");
    const r = checkApproval(sh);
    expect(r.ok).toBe(false);
    expect(r.problems.join(" ")).toMatch(/approved/);
  });
  it("refuses a pick with no clip folder", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "mk-index-"));
    const { sh } = writeFixture(root, false);
    fs.writeFileSync(path.join(sh, "index.md"), "picks: C01, C09\nbackups: \napproved: auto 2026-01-01\n");
    expect(checkApproval(sh).problems.join(" ")).toMatch(/C09/);
  });
});

describe("workspace", () => {
  it("reads only the ## Shorts keys and the settings file", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "mk-ws-"));
    const { workspace, sh } = writeFixture(root, false);
    expect(findWorkspace(sh)).toBeNull();
    const keys = workspaceKeys(workspace);
    expect(keys.style_package).toBe(path.join(workspace, "design", "plain"));
    expect(keys.libraries).toBeUndefined();
    const s = loadSettings(keys);
    expect(s.end.line).toBe("Follow for more");
    expect(s.captions.max_words).toBe(4);
    expect(s.audio.true_peak).toBeLessThanOrEqual(-1);
  });
});
