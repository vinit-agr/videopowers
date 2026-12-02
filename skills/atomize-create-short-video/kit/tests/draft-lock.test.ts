/**
 * The background draft lock (draftlock.ts): claimed in one step, held by exactly one run even when several start at
 * the same moment, handed to the child that renders, and released only by its holder.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { claimDraftRun, draftPidFile, handDraftRun, liveDraftOwner, readDraftOwner, releaseDraftRun } from "../draftlock";
import { SKILL } from "../util";

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "mk-lock-"));
const TSX = path.join(SKILL, "node_modules", ".bin", "tsx");

describe("the background draft lock", () => {
  it("lets one claim in, refuses the next, and frees only for its own token", () => {
    const mk = tmp();
    const a = claimDraftRun(mk);
    expect(a.held).toBe(false);
    expect(readDraftOwner(mk)).toMatchObject({ pid: process.pid, token: a.owner.token });
    const b = claimDraftRun(mk);
    expect(b.held).toBe(true);
    expect(b.owner.token).toBe(a.owner.token);
    expect(releaseDraftRun(mk, "someone-else")).toBe(false);
    expect(releaseDraftRun(mk, undefined)).toBe(false);
    expect(fs.existsSync(draftPidFile(mk))).toBe(true);
    expect(releaseDraftRun(mk, a.owner.token)).toBe(true);
    expect(fs.existsSync(draftPidFile(mk))).toBe(false);
    expect(claimDraftRun(mk).held).toBe(false);
  });

  it("takes over a dead owner, an old plain-pid file and a finished run, but not a live one", () => {
    const mk = tmp();
    fs.writeFileSync(draftPidFile(mk), JSON.stringify({ pid: 2 ** 22 + 12345, token: "old" }));
    expect(liveDraftOwner(mk, "", () => false)).toBeNull();
    expect(claimDraftRun(mk).held).toBe(false);
    fs.writeFileSync(draftPidFile(mk), String(process.pid));
    expect(liveDraftOwner(mk)).toMatchObject({ pid: process.pid });
    expect(liveDraftOwner(mk, "draft run started\n...\ndraft run finished 2026-01-01T00:00:00Z\n")).toBeNull();
    expect(claimDraftRun(mk, "draft run finished 2026-01-01T00:00:00Z\n").held).toBe(false);
  });

  it("never lets the previous run's finished log free a live claim (two starts right after a run)", () => {
    const mk = tmp();
    const oldLog = "draft run started 2026-01-01T00:00:00Z for C01\ndraft run finished 2026-01-01T00:05:00Z\n";
    const first = claimDraftRun(mk, oldLog);
    expect(first.held).toBe(false);
    // the second run read the same old log before the first one rewrote it
    const second = claimDraftRun(mk, oldLog);
    expect(second.held).toBe(true);
    expect(second.owner.token).toBe(first.owner.token);
    expect(liveDraftOwner(mk, oldLog)?.token).toBe(first.owner.token);
    expect(fs.readdirSync(mk).filter((f) => f.endsWith(".tmp"))).toEqual([]);
  });

  it("hands the lock to the child that renders; the parent's token still releases it", () => {
    const mk = tmp();
    const { owner } = claimDraftRun(mk);
    const child = spawn(process.execPath, ["-e", "setTimeout(() => {}, 5000)"], { stdio: "ignore" });
    try {
      expect(handDraftRun(mk, owner.token, child.pid!)).toBe(true);
      expect(readDraftOwner(mk)).toMatchObject({ pid: child.pid, token: owner.token });
      expect(liveDraftOwner(mk)?.pid).toBe(child.pid);
      expect(claimDraftRun(mk).held).toBe(true);
      expect(handDraftRun(mk, "not-the-owner", process.pid)).toBe(false);
      expect(releaseDraftRun(mk, owner.token)).toBe(true);
      // released (the run finished first): a late hand-over changes nothing
      expect(handDraftRun(mk, owner.token, child.pid!)).toBe(false);
      expect(fs.existsSync(draftPidFile(mk))).toBe(false);
    } finally {
      child.kill();
    }
  });

  it("gives the lock to exactly one of several runs started at the same moment", async () => {
    expect(fs.existsSync(TSX)).toBe(true);
    const mk = tmp();
    // every claimant stays alive until all have reported, so the winner's claim stays live throughout
    const procs = Array.from({ length: 6 }, () =>
      spawn(TSX, [path.join(SKILL, "kit", "tests", "claim-child.ts"), mk, "15000"], { stdio: ["ignore", "pipe", "pipe"] }));
    let runs: string[];
    try {
      runs = await Promise.all(procs.map((p) => new Promise<string>((resolve, reject) => {
        let out = "";
        p.stdout!.on("data", (d) => { out += d; if (out.includes("\n")) resolve(out.trim()); });
        p.on("error", reject);
        p.on("exit", (code) => { if (!out.includes("\n")) reject(new Error(`claimant exited ${code}`)); });
      })));
    } finally {
      for (const p of procs) p.kill();
    }
    const results = runs.map((r) => JSON.parse(r) as { held: boolean; pid: number; owner: number });
    const winners = results.filter((r) => !r.held);
    expect(winners).toHaveLength(1);
    for (const r of results.filter((x) => x.held)) expect(r.owner).toBe(winners[0].pid);
  }, 30000);
});

describe("refuseWhileDrafting uses the lock", () => {
  it("reads the owner through liveDraftOwner, and the background start claims before touching the log", () => {
    const cli = fs.readFileSync(path.join(SKILL, "kit", "cli.ts"), "utf8");
    const bg = cli.slice(cli.indexOf("function draftInBackground"), cli.indexOf("function recordUserFix"));
    expect(bg.indexOf("claimDraftRun(")).toBeGreaterThan(0);
    expect(bg.indexOf("claimDraftRun(")).toBeLessThan(bg.indexOf("rotateLog("));
    expect(bg.indexOf("claimDraftRun(")).toBeLessThan(bg.indexOf("spawn("));
    expect(cli).not.toMatch(/rmSync\(path\.join\(st\.mk, "draft-run\.pid"\)/);
  });
});
