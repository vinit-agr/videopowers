/**
 * End-to-end smoke test on a synthetic fixture: start, cut, joins, plan, apply (with one small graphic),
 * music and sound effects, stills sheet, one small draft and its checks. The draft runs in the background, started
 * twice at the same moment: exactly one may start, and edits stay refused until it finishes.
 * Run: pnpm smoke [--keep]. Output in $TMPDIR/shorts-maker-smoke.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import { must, run } from "../util";
import { writeFixture } from "./fixture";

const root = path.join(os.tmpdir(), "shorts-maker-smoke");
const t0 = Date.now();
const { sh, workspace } = writeFixture(root, true);
const kit = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TSX = path.join(kit, "..", "node_modules", "tsx", "dist", "cli.mjs");
const mkAsync = (...args: string[]) => new Promise<{ code: number; out: string }>((resolve) => {
  const p = spawn(process.execPath, [TSX, path.join(kit, "cli.ts"), ...args], { stdio: ["ignore", "pipe", "pipe"] });
  let out = "";
  p.stdout.on("data", (d) => { out += d; });
  p.stderr.on("data", (d) => { out += d; });
  p.on("exit", (code) => resolve({ code: code ?? 1, out }));
});
const mk = (...args: string[]) => {
  const t = Date.now();
  const r = must(process.execPath, [TSX, path.join(kit, "cli.ts"), ...args], { stdio: ["ignore", "pipe", "pipe"] });
  process.stdout.write(`$ mk ${args.join(" ")}  (${((Date.now() - t) / 1000).toFixed(1)} s)\n${r.stdout}`);
  return r.stdout;
};

mk("start", sh, "--workspace", workspace);
mk("cut", sh);
mk("joins", sh);
mk("plan", sh);
const planFile = path.join(sh, "maker", "C01", "plan.json");
const plan = JSON.parse(fs.readFileSync(planFile, "utf8"));
plan.moments = [{ id: "g1", layout: "card", from: "Taste every dish", to: "5 minutes", builds: ["5 minutes"], text: ["5 minutes"], idea: "a timer that stops before 5 minutes", named: [], media: null }];
fs.writeFileSync(planFile, JSON.stringify(plan, null, 2));
mk("apply", sh);
fs.writeFileSync(path.join(sh, "maker", "studio", "src", "shorts", "C01", "graphics.tsx"), `import React from "react";
import type { Graphics } from "../../runtime/slot";

// one centred group, about half the panel: the number on top, its bar below on a track (the stage)
const W = 0.8, H = 0.8;
export const GRAPHICS: Graphics = {
  stage: ({ box, enter, look }) => (
    <div style={{ position: "absolute", left: box.w * (1 - W) / 2, top: box.h * (0.1 + H * 0.55), width: box.w * W, height: box.h * H * 0.35,
      borderRadius: look.radius, background: look.muted, opacity: 0.35 * enter(0) }} />
  ),
  g1: ({ box, enter, look, sizes }) => {
    const q = enter("5 minutes");
    return (
      <div style={{ position: "absolute", inset: 0 }}>
        <div style={{ position: "absolute", left: 0, top: box.h * 0.1 + sizes.gap, width: box.w, textAlign: "center", fontFamily: look.fonts.display,
          fontWeight: look.fonts.displayWeight, fontSize: sizes.keyNumber, lineHeight: 1, color: look.ink, opacity: q, whiteSpace: "nowrap" }}>
          {"5 minutes"}
        </div>
        <div style={{ position: "absolute", left: box.w * (1 - W) / 2, top: box.h * (0.1 + H * 0.55), width: box.w * W * 0.8 * q, height: box.h * H * 0.35,
          borderRadius: look.radius, background: look.good }} />
      </div>
    );
  },
};
`);
mk("apply", sh, "--ids", "C01");
mk("music", sh);
mk("sfx", sh, "--set");
mk("apply", sh, "--ids", "C01");
mk("stills", sh, "--tag", "smoke");
// the first draft waits for the user's OK on the stills: record a stand-in OK, as the user would give it
mk("stills", sh, "--approved", "--by", "smoke test", "--note", "stills ok");
// two background drafts started at the same moment: exactly one starts, the other is refused; edits wait for it
const runLog = path.join(sh, "maker", "draft-run.log");
const draftTwiceAtOnce = async (label: string) => {
  const both = await Promise.all([mkAsync("draft", sh, "--background"), mkAsync("draft", sh, "--background")]);
  const started = both.filter((r) => r.code === 0);
  const refused = both.filter((r) => r.code !== 0);
  process.stdout.write(`$ mk draft --background (twice at once, ${label})\n${both.map((r) => r.out).join("")}`);
  if (started.length !== 1 || !/drafts rendering in the background/.test(refused[0]?.out ?? "")) {
    throw new Error(`${label}: expected exactly one background draft to start: ${started.length} started`);
  }
  for (const cmd of ["apply", "cut", "start"]) {
    const blocked = run(process.execPath, [TSX, path.join(kit, "cli.ts"), cmd, sh, ...(cmd === "apply" ? ["--ids", "C01"] : [])]);
    if (blocked.code === 0 || !/waits until it ends/.test(blocked.stderr)) throw new Error(`${cmd} ran during a background draft:\n${blocked.stdout}${blocked.stderr}`);
  }
  process.stdout.write("$ mk apply, cut, start (during the draft): refused, as they should be\n");
  for (const until = Date.now() + 15 * 60_000; ;) {
    const log = fs.existsSync(runLog) ? fs.readFileSync(runLog, "utf8") : "";
    if (/draft run finished/.test(log)) {
      process.stdout.write(log);
      if (/finished with an error/.test(log)) throw new Error("the background draft failed");
      break;
    }
    if (Date.now() > until) throw new Error("the background draft did not finish in 15 min");
    await new Promise((r) => setTimeout(r, 2000));
  }
  if (fs.existsSync(path.join(sh, "maker", "draft-run.pid"))) throw new Error("the finished draft left its lock behind");
};
await draftTwiceAtOnce("first draft");
// again right after a finished run: the old log ends "draft run finished", which must not free the new run's lock
await draftTwiceAtOnce("after a finished run");
mk("apply", sh, "--ids", "C01"); // free again
const draft = path.join(sh, "maker", "C01", "drafts", "C01-v2.mp4");
const sheet = path.join(sh, "maker", "C01", "stills", "sheet-smoke.jpg");
for (const f of [draft, sheet]) if (!fs.existsSync(f)) throw new Error(`missing ${f}`);
const checks = JSON.parse(fs.readFileSync(draft.replace(/\.mp4$/, "-checks.json"), "utf8"));
// steps only the user can allow: refused without their words, recorded with them
const cliRun = (...args: string[]) => run(process.execPath, [TSX, path.join(kit, "cli.ts"), ...args]);
for (const args of [["final", sh, "--force"], ["start", sh, "--no-stills"]]) {
  const r = cliRun(...args);
  if (r.code === 0 || !/needs the user's own words/.test(r.stderr)) throw new Error(`mk ${args.join(" ")} ran without the user's words:\n${r.stdout}${r.stderr}`);
}
process.stdout.write("$ mk final --force, start --no-stills (without the user's words): refused, as they should be\n");
// the same stills approved again after the drafts: no new series
const again = mk("stills", sh, "--approved", "--by", "smoke test", "--note", "stills ok again");
if (!/older than draft v2/.test(again) || /new series r\d/.test(again)) throw new Error(`approving the same sheet again started a new series:\n${again}`);
mk("final", sh, "--force", "--by", "smoke test", "--note", "render the final anyway");
const forced = JSON.parse(fs.readFileSync(path.join(sh, "maker", "state.json"), "utf8")).forced ?? [];
if (!forced.some((f: { cmd: string; by: string }) => f.cmd === "final" && f.by === "smoke test")) throw new Error("final --force was not recorded");
const fin = fs.readdirSync(path.join(sh, "maker", "final")).find((n) => n.endsWith(".mp4"));
if (!fin) throw new Error("no final");
mk("page", sh);
process.stdout.write(`\nsmoke: ${checks.pass ? "checks pass" : "checks FAIL"} (${checks.errors} error(s), ${checks.warnings} warning(s)) in ${((Date.now() - t0) / 1000).toFixed(0)} s\n`);
process.stdout.write(`draft: ${draft}\nstills sheet: ${sheet}\n`);
if (!checks.pass) process.exit(1);
