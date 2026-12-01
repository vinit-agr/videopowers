/**
 * The look: the style package named by the workspace's `style package` key (the repo's mg-design format:
 * tokens.ts exporting TOKENS, optional SHORTS, optional fonts.ts with loadFonts, optional assets/). It is copied
 * into the studio at design/active/<name>/ and src/style.ts is written to re-export it. With no package the
 * studio keeps its plain neutral look.
 */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { Look, NEUTRAL, resolveLook } from "../templates/studio/src/runtime/look";
import { copyDir, writeText } from "./util";

/**
 * What a package brings: `fonts` (fonts.ts), `assets` (assets/, copied to public/style/; icons as files in
 * assets/icons/), `parts` (parts.tsx: shared components builders import from src/style-parts, and an optional
 * `Backdrop` the runtime draws over the whole stage), `extras` (every other export of tokens.ts, in STYLE).
 */
export type StyleInfo = { name: string; source: string | null; neutral: boolean; fonts: boolean; assets: boolean; extras: string[]; parts?: string[]; icons?: number };

export function checkPackage(dir: string): string[] {
  const bad: string[] = [];
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) return [`style package: no folder ${dir}`];
  const tokens = path.join(dir, "tokens.ts");
  if (!fs.existsSync(tokens)) bad.push(`style package: ${tokens} missing`);
  else if (!/export\s+const\s+TOKENS\b/.test(fs.readFileSync(tokens, "utf8"))) bad.push("style package: tokens.ts does not export TOKENS");
  return bad;
}

/** Copy the package into the studio and write src/style.ts. Returns what was found. */
export function installStyle(studio: string, pkg: string | null): StyleInfo {
  const styleTs = path.join(studio, "src", "style.ts");
  const partsTs = path.join(studio, "src", "style-parts.ts");
  if (!pkg) {
    writeText(styleTs, neutralStyleTs());
    writeText(partsTs, partsReexport(null));
    return { name: "neutral", source: null, neutral: true, fonts: false, assets: false, extras: [], parts: [], icons: 0 };
  }
  const name = path.basename(pkg).replace(/[^a-zA-Z0-9_-]/g, "-");
  const dst = path.join(studio, "design", "active", name);
  fs.rmSync(dst, { recursive: true, force: true });
  copyDir(pkg, dst, (rel) => rel.startsWith(".") || rel.includes("node_modules"));
  const fonts = fs.existsSync(path.join(dst, "fonts.ts"));
  const assets = fs.existsSync(path.join(dst, "assets"));
  if (assets) copyDir(path.join(dst, "assets"), path.join(studio, "public", "style"));
  const src = fs.readFileSync(path.join(dst, "tokens.ts"), "utf8");
  const extras = exportNames(src).filter((n) => n !== "TOKENS");
  const partsFile = ["parts.tsx", "parts.ts"].find((n) => fs.existsSync(path.join(dst, n)));
  const parts = partsFile ? exportNames(fs.readFileSync(path.join(dst, partsFile), "utf8")) : [];
  const iconDir = path.join(dst, "assets", "icons");
  const icons = fs.existsSync(iconDir) ? fs.readdirSync(iconDir).filter((n) => /\.(svg|png|webp)$/i.test(n)).length : 0;
  writeText(styleTs, packageStyleTs(name, fonts, parts.includes("Backdrop")));
  writeText(partsTs, partsReexport(partsFile ? name : null));
  return { name, source: pkg, neutral: false, fonts, assets, extras, parts, icons };
}

/**
 * The @remotion versions a style package was written against that differ from the studio's: from the nearest
 * package.json at or up to two folders above the package (a package made in a video's Remotion project sits
 * there), its `remotion` and `@remotion/*` entries. Its fonts.ts runs on the studio's versions, so a different one
 * deserves a look at the look sheet. Empty when they match or nothing says.
 */
export function remotionMismatch(pkg: string, studio: string): string[] {
  const deps = (f: string): Record<string, string> => {
    try {
      const j = JSON.parse(fs.readFileSync(f, "utf8"));
      return { ...(j.dependencies || {}), ...(j.devDependencies || {}) };
    } catch {
      return {};
    }
  };
  const mine = deps(path.join(studio, "package.json"));
  let dir = path.resolve(pkg);
  for (let up = 0; up <= 2; up++, dir = path.dirname(dir)) {
    const f = path.join(dir, "package.json");
    if (!fs.existsSync(f)) continue;
    return remotionDiff(deps(f), mine).map((d) => `${d} (${f})`);
  }
  return [];
}

/** `name: theirs, studio mine` for each remotion package both list with different versions. Pure: tested. */
export function remotionDiff(theirs: Record<string, string>, mine: Record<string, string>): string[] {
  const clean = (v: string) => v.replace(/^[\^~=v]+/, "");
  return Object.keys(theirs).filter((n) => (n === "remotion" || n.startsWith("@remotion/")) && mine[n] && clean(theirs[n]) !== clean(mine[n]))
    .map((n) => `${n} ${theirs[n]}, the studio has ${mine[n]}`);
}

/** The names a module exports (`export const|let|function|class NAME`, and `export { a, b as c }`). Pure: tested. */
export function exportNames(src: string): string[] {
  const out = [...src.matchAll(/export\s+(?:const|let|var|function\*?|class|async\s+function)\s+([A-Za-z_$][\w$]*)/g)].map((m) => m[1]);
  for (const m of src.matchAll(/export\s*\{([^}]*)\}/g)) {
    for (const part of m[1].split(",")) {
      const n = part.trim().split(/\s+as\s+/).pop()?.trim();
      if (n && /^[A-Za-z_$][\w$]*$/.test(n)) out.push(n);
    }
  }
  return [...new Set(out)];
}

function partsReexport(name: string | null): string {
  return name
    ? `// Generated by the toolkit (\`start\`) from the style package "${name}": its shared components (parts.tsx) for graphics to
// import (\`import { Card } from "../../style-parts"\`). Never edit: change the package.
export * from "../design/active/${name}/parts";
`
    : `// Generated by the toolkit (\`start\`): the style package's shared components (its parts.tsx), for graphics to
// import (\`import { Card } from "../../style-parts"\`). This package has none.
export {};
`;
}

function neutralStyleTs(): string {
  return `// Generated by the toolkit (\`start\`): no style package, so the plain neutral look.
import type React from "react";
import { NEUTRAL, resolveLook } from "./runtime/look";

export const TOKENS = NEUTRAL;
export const SHORTS = null;
export const STYLE: Record<string, unknown> = {};
export const LOOK = resolveLook(NEUTRAL, null, true);
export const loadStyleFonts = (): void => {};
export const StyleBackdrop: React.FC<{ width: number; height: number; frame: number }> | null = null;
`;
}

function packageStyleTs(name: string, fonts: boolean, backdrop = false): string {
  return `// Generated by the toolkit (\`start\`) from the style package "${name}". Never edit: change the package.
// Graphics read colours and fonts from LOOK, and any extra export of the package (a palette, rules) from STYLE.
import * as PKG from "../design/active/${name}/tokens";
${fonts ? `import { loadFonts } from "../design/active/${name}/fonts";\n` : ""}${backdrop ? `import { Backdrop } from "../design/active/${name}/parts";\n` : ""}import type React from "react";
import { BaseTokensLike, resolveLook } from "./runtime/look";

const P = PKG as unknown as Record<string, any>;
export const TOKENS = P.TOKENS as BaseTokensLike;
export const SHORTS = (P.SHORTS ?? null) as Record<string, any> | null;
export const STYLE: Record<string, any> = P;
export const LOOK = resolveLook(TOKENS, SHORTS, false);
export const loadStyleFonts = (): void => {${fonts ? " loadFonts();" : ""} };
/** The package's own backdrop (parts.tsx \`Backdrop\`), drawn by the runtime over the whole stage, or null. */
export const StyleBackdrop = ${backdrop ? "Backdrop as unknown as React.FC<{ width: number; height: number; frame: number }>" : "null as React.FC<{ width: number; height: number; frame: number }> | null"};
`;
}

/** Resolve the look in Node (for paging and checks) by importing the copied tokens.ts. */
export async function loadLook(studio: string, info: StyleInfo): Promise<Look> {
  if (info.neutral) return resolveLook(NEUTRAL, null, true);
  const file = path.join(studio, "design", "active", info.name, "tokens.ts");
  const mod: any = await import(pathToFileURL(file).href);
  if (!mod.TOKENS) throw new Error(`style package ${info.name}: tokens.ts has no TOKENS export`);
  return resolveLook(mod.TOKENS, mod.SHORTS ?? null, false);
}
