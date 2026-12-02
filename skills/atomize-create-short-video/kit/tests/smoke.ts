/**
 * End-to-end smoke test on a synthetic fixture: start, cut, joins, plan, apply (with one small graphic),
 * music and sound effects, stills sheet, one small draft and its checks. Run: pnpm smoke [--keep]. Output in $TMPDIR/shorts-maker-smoke.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { must } from "../util";
import { writeFixture } from "./fixture";

const root = path.join(os.tmpdir(), "shorts-maker-smoke");
const t0 = Date.now();
const { sh, workspace } = writeFixture(root, true);
const kit = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const mk = (...args: string[]) => {
  const t = Date.now();
  const r = must(path.join(kit, "..", "node_modules", ".bin", "tsx"), [path.join(kit, "cli.ts"), ...args], { stdio: ["ignore", "pipe", "pipe"] });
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
mk("draft", sh);
const draft = path.join(sh, "maker", "C01", "drafts", "C01-v1.mp4");
const sheet = path.join(sh, "maker", "C01", "stills", "sheet-smoke.jpg");
for (const f of [draft, sheet]) if (!fs.existsSync(f)) throw new Error(`missing ${f}`);
const checks = JSON.parse(fs.readFileSync(draft.replace(/\.mp4$/, "-checks.json"), "utf8"));
mk("final", sh, "--force");
const fin = fs.readdirSync(path.join(sh, "maker", "final")).find((n) => n.endsWith(".mp4"));
if (!fin) throw new Error("no final");
mk("page", sh);
process.stdout.write(`\nsmoke: ${checks.pass ? "checks pass" : "checks FAIL"} (${checks.errors} error(s), ${checks.warnings} warning(s)) in ${((Date.now() - t0) / 1000).toFixed(0)} s\n`);
process.stdout.write(`draft: ${draft}\nstills sheet: ${sheet}\n`);
if (!checks.pass) process.exit(1);
