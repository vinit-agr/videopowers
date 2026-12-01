import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { SKILL } from "../util";

const SKIP = new Set(["node_modules", "pnpm-lock.yaml", ".DS_Store"]);

function files(dir: string, rel = ""): string[] {
  return fs.readdirSync(path.join(dir, rel)).flatMap((n) => {
    if (SKIP.has(n)) return [];
    const r = path.join(rel, n);
    return fs.statSync(path.join(dir, r)).isDirectory() ? files(dir, r) : [r];
  });
}

const TEXT = /\.(md|ts|tsx|mjs|json|yaml|html)$/;
const all = files(SKILL).filter((f) => TEXT.test(f) || f.endsWith(".gitignore"));
const read = (f: string) => fs.readFileSync(path.join(SKILL, f), "utf8");
const skillMd = read("SKILL.md");

// Words that would tie this public skill to one company, team or niche are not kept in the repo. Set
// SKILL_PRIVATE_WORDS to a file with one word or regular expression per line (matched as a whole word, any case;
// blank lines and lines starting with # are skipped) to check for them; with none, that check is skipped.
function privateWords(): RegExp[] | null {
  const f = process.env.SKILL_PRIVATE_WORDS;
  if (!f || !fs.existsSync(f)) return null;
  const lines = fs.readFileSync(f, "utf8").split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
  return lines.map((w) => new RegExp(`(?<![A-Za-z0-9_])(?:${w})(?![A-Za-z_])`, "i"));
}
const PRIVATE = privateWords();
const SKIP_REASON = "skipped: SKILL_PRIVATE_WORDS is not set or names no file";

describe("SKILL.md", () => {
  it("has the frontmatter and the family's headings", () => {
    expect(skillMd.startsWith("---\nname: atomize-create-short-video\ndescription: ")).toBe(true);
    for (const h of ["## Call", "## Inputs", "## Workspace", "## How the work is split", "## Steps", "## Hard rules", "## Finish"]) {
      expect(skillMd).toContain(`\n${h}\n`);
    }
  });
  it("names the five calls", () => {
    for (const c of ["<video>`", "<video> no stills`", "<video> only C01,C04`", "<video> into <folder>`", "<video> test run`"]) {
      expect(skillMd).toContain(`atomize-create-short-video ${c}`);
    }
  });
  it("points only at files that exist", () => {
    const docs = all.filter((f) => f.endsWith(".md"));
    for (const d of docs) {
      for (const m of read(d).matchAll(/`REF\/([a-z-]+\.md)`/g)) expect(fs.existsSync(path.join(SKILL, "references", m[1])), `${d}: REF/${m[1]}`).toBe(true);
    }
    expect(fs.existsSync(path.join(SKILL, "templates", "studio", "package.json"))).toBe(true);
    for (const r of ["layouts", "captions", "graphics", "sound", "checks", "hand-over", "reviewer-brief", "graphics-brief", "workspace-settings", "plan-format"]) {
      expect(fs.existsSync(path.join(SKILL, "references", `${r}.md`)), r).toBe(true);
    }
  });
  it("uses only toolkit commands that exist", () => {
    const cli = read("kit/cli.ts");
    const docs = all.filter((f) => f.endsWith(".md")).map(read).join("\n");
    const used = new Set([...docs.matchAll(/`mk ([a-z]+)/g), ...docs.matchAll(/ mk ([a-z]+) SH/g)].map((m) => m[1]));
    expect(used.size).toBeGreaterThan(8);
    for (const c of used) expect(cli.includes(`case "${c}"`) || cli.includes(`cmd === "${c}"`), `mk ${c}`).toBe(true);
  });
});

describe("agent briefs", () => {
  it("have Read, Do and Return, and ask for JSON lines", () => {
    for (const b of ["reviewer-brief.md", "graphics-brief.md"]) {
      const t = read(path.join("references", b));
      for (const h of ["## Read", "## Do", "## Return"]) expect(t, `${b} ${h}`).toContain(`\n${h}\n`);
      expect(t).toMatch(/JSON line/);
    }
  });
});

describe("public text", () => {
  it("has no em dashes and no emojis", () => {
    for (const f of all) {
      const t = read(f);
      expect(t.includes(String.fromCharCode(0x2014)), `${f}: em dash`).toBe(false);
      expect(/\p{Extended_Pictographic}/u.test(t), `${f}: emoji`).toBe(false);
    }
  });
  it("names no private path", () => {
    for (const f of all) {
      const t = read(f).toLowerCase();
      for (const p of ["users", "home"].map((d) => `/${d}/`)) expect(t.includes(p), `${f}: a private path`).toBe(false);
    }
  });
  it.skipIf(!PRIVATE)(`names none of the private words${PRIVATE ? "" : ` (${SKIP_REASON})`}`, () => {
    for (const f of all) {
      const t = read(f);
      for (const w of PRIVATE!) expect(w.test(t), `${f}: ${w.source}`).toBe(false);
    }
  });
});

import { CAPTIONS, GRAPHIC_SIZES, LAYOUT, LIMITS } from "../../templates/studio/src/runtime/defaults";

describe("the craft rules in the references match the runtime", () => {
  const layouts = read("references/layouts.md");
  const captions = read("references/captions.md");
  const graphics = read("references/graphics.md");
  const p = LAYOUT.panel, c = LAYOUT.card;
  it("give the layout and caption geometry the runtime uses", () => {
    for (const doc of [layouts, skillMd]) {
      expect(doc).toContain(`y ${p.y} to ${p.y + p.h}`);
      expect(doc).toContain(`y ${c.y} to ${c.y + c.h}`);
      expect(doc).toContain(`y ${CAPTIONS.band.top} to ${CAPTIONS.band.bottom}`);
    }
    expect(captions).toContain(`y ${CAPTIONS.y}`);
    expect(layouts).toContain(`${LIMITS.changesPer30s} layout changes per 30 s`);
  });
  it("state the size scale and the balance range the checks use", () => {
    expect(graphics).toContain(`key numbers ${GRAPHIC_SIZES.keyNumber} px`);
    expect(graphics).toContain(`labels ${GRAPHIC_SIZES.label} px`);
    expect(graphics).toContain(`icons 72 to ${GRAPHIC_SIZES.icon} px`);
    expect(graphics).toContain(`hero numbers 110 to ${LIMITS.maxTextPx}`);
    expect(graphics).toContain(`at most about ${LIMITS.objectMaxW * 100} % of the box's width and ${LIMITS.objectMaxH * 100} % of its height`);
    expect(graphics).toContain(`${LAYOUT.slotPad} px on every side`);
    expect(graphics).toContain(`${LIMITS.balanceMin * 100} to ${LIMITS.balanceMax * 100} %`);
  });
  it("drop the old rules: animated moves, moving captions, keyword colours by default, fill 70 %", () => {
    const docs = all.filter((f) => f.endsWith(".md")).map(read).join("\n");
    for (const old of [/fills? about 70 %/, /speaker shrinks into the card over/, /on the face axis/, /540x960/, /only key and payoff words highlighted/]) {
      expect(old.test(docs), String(old)).toBe(false);
    }
    expect(graphics).toMatch(/## Motion language/);
    expect(captions).toMatch(/## One fixed place/);
    expect(captions).toMatch(/karaoke/);
  });
  it("document b-roll picking, credits and the share limit, and the path for a user-approved fix", () => {
    const plan = read("references/plan-format.md");
    expect(plan).toMatch(/## B-roll/);
    expect(plan).toContain("mk libraries SH --frames");
    expect(plan).toContain(`${Math.round(LIMITS.brollShareMax * 100)} %`);
    expect(skillMd).toContain("--user-fix");
    expect(read("kit/cli.ts")).toContain('flags["user-fix"]');
  });
});
