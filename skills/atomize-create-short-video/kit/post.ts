/**
 * Post texts (one file per short, a section per platform) and the credits list.
 * The kit writes the scaffold; the main session fills it from the clip's own words; lintPost() checks it.
 */
import fs from "node:fs";
import path from "node:path";
import type { Clip } from "./finder";
import { spokenNumbers, unsaidNumbers } from "./words";

export const PLATFORMS: Record<string, { title: string; fields: { name: string; max: number; aim?: number; hint: string }[] }> = {
  "youtube-shorts": {
    title: "YouTube Shorts",
    fields: [
      { name: "Title", max: 100, aim: 60, hint: "the short's headline (the hook title or close to it), every number said in the clip" },
      { name: "Description", max: 5000, aim: 300, hint: "two or three plain lines on what the viewer gets, then the hashtags" },
    ],
  },
  "instagram-reels": {
    title: "Instagram Reels",
    fields: [{ name: "Caption", max: 2200, aim: 400, hint: "first line is the hook, then the payoff in one or two lines, 3 to 5 hashtags" }],
  },
  tiktok: {
    title: "TikTok",
    fields: [{ name: "Caption", max: 2200, aim: 150, hint: "one short line with the hook, then 3 to 5 hashtags" }],
  },
  linkedin: {
    title: "LinkedIn",
    fields: [
      { name: "Post", max: 3000, aim: 900, hint: "a first line that stops the scroll, the point in short lines, one question or ask at the end" },
      { name: "First comment", max: 1250, hint: "the link to the full video, when there is one" },
    ],
  },
};

export function postScaffold(clip: Clip, platforms: string[], hashtags: string[]): string {
  const out = [
    `# ${clip.id}: ${clip.hook_title}`,
    "",
    "<!-- Fill every {{...}} from the clip's own words (card.md). Nothing the speaker did not say; numbers as said;",
    "     no em dashes; one ask per post. `post --lint` checks it. -->",
    "",
    `Payoff: ${clip.payoff}`,
    `Hashtags from the workspace: ${hashtags.join(" ") || "none"}`,
    "",
  ];
  for (const p of platforms) {
    const spec = PLATFORMS[p];
    if (!spec) continue;
    out.push(`## ${spec.title}`, "");
    for (const f of spec.fields) {
      out.push(`### ${f.name}`, `<!-- max ${f.max} characters${f.aim ? `, aim about ${f.aim}` : ""}: ${f.hint} -->`, `{{${f.name.toLowerCase()}}}`, "");
    }
  }
  return out.join("\n");
}

export function parsePost(text: string): Record<string, Record<string, string>> {
  const out: Record<string, Record<string, string>> = {};
  let plat = "", field = "";
  for (const line of text.split("\n")) {
    const h2 = /^## (.+)$/.exec(line);
    const h3 = /^### (.+)$/.exec(line);
    if (h2) {
      plat = h2[1].trim();
      out[plat] = {};
      field = "";
    } else if (h3 && plat) {
      field = h3[1].trim();
      out[plat][field] = "";
    } else if (plat && field && !/^<!--.*-->$/.test(line.trim())) {
      out[plat][field] += (out[plat][field] ? "\n" : "") + line;
    }
  }
  for (const p of Object.values(out)) for (const k of Object.keys(p)) p[k] = p[k].trim();
  return out;
}

export function lintPost(text: string, clip: Clip, platforms: string[]): string[] {
  const bad: string[] = [];
  const parsed = parsePost(text);
  const said = spokenNumbers(clip.words);
  if (/\{\{[^}]*\}\}/.test(text.replace(/<!--[\s\S]*?-->/g, ""))) bad.push("unfilled {{...}} left");
  if (/\u2014/.test(text)) bad.push("an em dash");
  for (const p of platforms) {
    const spec = PLATFORMS[p];
    if (!spec) continue;
    const sec = parsed[spec.title];
    if (!sec) {
      bad.push(`no section "## ${spec.title}"`);
      continue;
    }
    for (const f of spec.fields) {
      const v = sec[f.name] ?? "";
      if (!v && f.name !== "First comment") bad.push(`${spec.title} ${f.name}: empty`);
      if (v.length > f.max) bad.push(`${spec.title} ${f.name}: ${v.length} characters (max ${f.max})`);
      const textOnly = v.replace(/https?:\/\/\S+/g, "").replace(/#\w+/g, "");
      for (const n of unsaidNumbers(textOnly, said)) bad.push(`${spec.title} ${f.name}: the number ${n} is never said in the clip`);
    }
  }
  return bad;
}

export type CreditLine = { what: string; credit: string; used_in: string[] };

export function fontNames(stylePkgDir: string | null): string[] {
  if (!stylePkgDir) return [];
  const f = path.join(stylePkgDir, "fonts.ts");
  if (!fs.existsSync(f)) return [];
  const src = fs.readFileSync(f, "utf8");
  return [...src.matchAll(/@remotion\/google-fonts\/([A-Za-z0-9]+)/g)].map((m) => m[1].replace(/([a-z])([A-Z])/g, "$1 $2"));
}

export function creditsMd(lines: CreditLine[], fonts: string[], styleName: string): string {
  const out = ["# Credits", "", "Everything in the shorts that someone else made, and where it came from.", ""];
  out.push("## Look", "", `- Style package: ${styleName}`);
  if (fonts.length) out.push(`- Fonts: ${fonts.join(", ")} (from Google Fonts; check each font's licence before use)`);
  out.push("- Rendered with Remotion on this machine (check Remotion's licence terms for your organisation)", "");
  out.push("## Media, sounds, logos and screenshots", "");
  if (!lines.length) out.push("None: every graphic was drawn for these shorts.");
  for (const l of lines) out.push(`- ${l.what}: ${l.credit || "NO CREDIT GIVEN"} (in ${l.used_in.join(", ")})`);
  return out.join("\n") + "\n";
}
