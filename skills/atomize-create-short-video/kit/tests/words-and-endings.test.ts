/**
 * Words and endings: hyphen words split by the transcript, a number kept with the word it counts, endings from
 * the workspace (the note, a loop, the thumbnail end card, a call to action), the long-stretch suggestions, the
 * bad-news rule, SVG code in the graphics-numbers check and the newest stills sheet.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { NEUTRAL, resolveLook } from "../../templates/studio/src/runtime/look";
import { pageProblems, paginate, srt } from "../captions";
import { geometryChecks } from "../checks";
import { buildCutList, outWords, OutWord } from "../cut";
import { badNews, concretePhrases, derive, longSpeakerStretches, numbersInSource, Plan, propose } from "../plan";
import { keyFrames, layoutReport, newestSheet } from "../sheet";
import { isCountedWord, joinSplitWords } from "../words";
import { DEFAULT_SETTINGS, endFromNotes, endModeName, endPreference, Settings, thumbnailFile } from "../workspace";
import { clipFixture, CLASSIC } from "./fixture";

function words(text: string, gapAfter: Record<number, number> = {}): OutWord[] {
  let t = 0;
  return text.split(" ").map((w, i) => {
    const s = t, e = t + 0.3;
    t = e + 0.05 + (gapAfter[i] ?? 0);
    return { w, s, e, from: Math.round(s * 30), to: Math.round(e * 30) };
  });
}
const opt = { maxWords: 4, maxChars: 26, breakGap: 0.35, size: 62, weight: 800, maxWidth: 860, fps: 30, fixes: {} };

describe("hyphen words split by the transcript", () => {
  it("joins them on the caption page and in the captions file", () => {
    const p = paginate(words("The front -end desk handles the walk -ins and the follow- up calls."), [], opt);
    const all = p.map((x) => x.text).join(" | ");
    expect(all).toContain("front-end");
    expect(all).toContain("walk-ins");
    expect(all).toContain("follow-up");
    expect(all).not.toMatch(/ -|- /);
    const file = srt(p, 30);
    expect(file).toContain("front-end");
    expect(file).not.toContain("front -end");
  });
  it("keeps the joined word's times from both halves", () => {
    const j = joinSplitWords(words("walk -ins"));
    expect(j.length).toBe(1);
    expect(j[0].w).toBe("walk-ins");
    expect(j[0].from).toBe(0);
    expect(j[0].to).toBeGreaterThan(9);
  });
  it("leaves a dash between words alone", () => {
    expect(joinSplitWords(words("this - that")).map((w) => w.w)).toEqual(["this", "-", "that"]);
  });
});

describe("a number stays with the word it counts", () => {
  it("never pages a number apart from its noun, even across a pause", () => {
    const p = paginate(words("That is 5 enquiries per 100 website visitors.", { 2: 0.5 }), [], opt);
    expect(p.some((x) => /\b5 enquiries\b/.test(x.text))).toBe(true);
    expect(p.some((x) => /\b5$/.test(x.text))).toBe(false);
    expect(pageProblems(p, opt).filter((x) => /split/.test(x.problem))).toEqual([]);
  });
  it("flags a page that ends on a number when its noun starts the next page", () => {
    const pages = [
      { from: 0, to: 30, text: "That is 5", width: 300, words: ["That", "is", "5"].map((t) => ({ text: t, from: 0, to: 30, tone: null })) },
      { from: 30, to: 60, text: "enquiries a day", width: 300, words: ["enquiries", "a", "day"].map((t) => ({ text: t, from: 30, to: 60, tone: null })) },
    ];
    expect(pageProblems(pages, opt).some((x) => /split from its unit "enquiries"/.test(x.problem))).toBe(true);
  });
  it("counts nouns, not helpers", () => {
    expect(isCountedWord("enquiries")).toBe(true);
    expect(isCountedWord("situations,")).toBe(true);
    expect(isCountedWord("of")).toBe(false);
    expect(isCountedWord("is")).toBe(false);
    expect(isCountedWord("five")).toBe(false);
  });
});

describe("the bad-news rule", () => {
  it("does not flag a weak word on its own", () => {
    expect(badNews("A voice agent can pick up the call when your team is busy.")).toBe(false);
    expect(badNews("Our calendar is full.")).toBe(false);
  });
  it("flags a weak word in a bad-news phrase, and a loss or a miss", () => {
    expect(badNews("You are full for weeks.")).toBe(true);
    expect(badNews("The line is busy for hours.")).toBe(true);
    expect(badNews("They answer only about 38% of calls.")).toBe(true);
    expect(badNews("Half the calls are missed.")).toBe(true);
    expect(badNews("The call goes to voicemail.")).toBe(true);
  });
});

describe("long speaker stretch suggestions", () => {
  const text = "So fix that first. Open more first delivery slots, increase warehouse capacity or keep a short list of partners you can send people to. And number three, this is the one that most people don't think about. An AI agent can book the call for you.";
  const ws = text.split(" ").map((w, i) => ({ w, from: i * 15 }));
  it("names concrete phrases from a spoken list, not number words or short names", () => {
    const got = longSpeakerStretches([{ layout: "speaker", from: 0, to: 20 * 30 }], ws, 30)[0].concrete;
    for (const bad of ["three", "one", "AI", "number three"]) expect(got).not.toContain(bad);
    expect(got).toContain("delivery slots");
    expect(got).toContain("warehouse capacity");
    expect(got).toContain("short list of partners");
  });
  it("puts list items first", () => {
    const p = concretePhrases("The phone system was old. We fixed the intake form, the call routing and the follow up.".split(" ").map((w) => ({ w })));
    expect(p.slice(0, 2)).toEqual(["intake form", "call routing"]);
    expect(p).toContain("phone system");
  });
});

describe("graphics code numbers", () => {
  it("skips SVG geometry and code caught between quotes", () => {
    const src = [
      `const f = (x: number) => 0.5;`,
      `export const GRAPHICS = { g1: ({ box }) => {`,
      `  const k = 2;`,
      `  return (<svg viewBox="0 0 120 120"><path d="M16 98 C16 70 40 50 60 50" /><polyline points="0,0 10,20 30,40" />`,
      `  <path d={\`M0 0 L\${box.w} 0\`} transform="translate(4 8)" /></svg>);`,
      `}};`,
    ].join("\n");
    expect(numbersInSource(src)).toEqual([]);
  });
  it("still finds a number shown as text", () => {
    const found = numbersInSource(`const G = () => (<div><span>5 in 100</span><Label text="7 days" /></div>);`).map((x) => x.text);
    expect(found).toContain("5 in 100");
    expect(found).toContain("7 days");
  });
});

describe("endings from the workspace", () => {
  const s = (end: Partial<Settings["end"]>): Settings => ({ ...CLASSIC, end: { ...DEFAULT_SETTINGS.end, ...end } });
  it("reads the ending from the shorts notes", () => {
    const notes = "# Notes\n\n- Captions: four words.\n- End: the speaker stays on screen; the long video's real thumbnail card rises with\n  \"Watch the full video\". Loops cleanly back to the first frame.\n- Music: none.\n";
    expect(endFromNotes(notes)).toBe("thumbnail");
    expect(endFromNotes("- Ending: a clean loop back to the opening line.\n")).toBe("loop");
    expect(endFromNotes("- End with a call to action pill.\n")).toBe("cta");
    expect(endFromNotes("- Music: a loop of the theme.\n")).toBeNull();
    expect(endFromNotes("- End: no end card; a small line, watch full, link in description.\n")).toBe("note");
    expect(endFromNotes("- Ending: the note ending, never a thumbnail.\n")).toBe("note");
    expect(endFromNotes("- Ending: Watch the full video, link in the description.\n")).toBe("note");
    expect(endFromNotes("- Graphics: big numbers.\n- No end card on any short.\n")).toBe("note");
  });
  it("takes the settings first, then the notes, else the note", () => {
    expect(endPreference(s({ mode: "cta" }), "- End: thumbnail card")).toEqual({ mode: "cta", from: "settings" });
    expect(endPreference(s({ line: "Watch the full video" }), "- End: thumbnail card")).toEqual({ mode: "thumbnail", from: "shorts notes" });
    expect(endPreference(s({ line: "Watch the full video" }), null)).toEqual({ mode: "note", from: "default" });
    expect(endModeName("end card")).toBe("thumbnail");
    expect(endModeName("pill")).toBe("cta");
  });
  it("finds the thumbnail in the settings, else none", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "thumb-"));
    fs.writeFileSync(path.join(dir, "thumb.jpg"), "x");
    expect(thumbnailFile(s({ thumbnail: "thumb.jpg" }), dir)).toBe(path.join(dir, "thumb.jpg"));
    expect(thumbnailFile(s({ thumbnail: "missing.jpg" }), dir)).toBeNull();
    expect(thumbnailFile(s({}), dir)).toBeNull();
  });

  const look = resolveLook(NEUTRAL, null, true);
  const clip = clipFixture();
  const cut = buildCutList(clip, 30, { maxPause: 0.5, keepPause: 0.3, applySync: true });
  const ws = outWords(clip, cut);
  const run = (plan: Plan, thumbnail: string | null, endWanted: { mode: "loop" | "cta" | "thumbnail"; from: string } | null = null) =>
    derive({ clip, plan, cut, words: ws, look, settings: s({ line: "Watch the full video" }), video: { src: "shorts/C01/speaker.mp4", w: 1280, h: 720 },
      publicPath: (f) => f, fileExists: () => true, thumbnail, endWanted });
  const plan = (): Plan => ({ ...propose(clip, s({}), look, { mode: "thumbnail" }), moments: [] });

  it("proposes the ending the workspace asks for", () => {
    const p = plan();
    expect(p.end.mode).toBe("thumbnail");
    expect(p.end.line).toBe("Watch the full video");
  });
  it("draws the thumbnail end card over the speaker in the card, never covering the face", () => {
    const r = run(plan(), "lib/C01/end-thumbnail.jpg");
    expect(r.problems.filter((x) => x.level === "error")).toEqual([]);
    const d = r.data;
    expect(d.end.mode).toBe("thumbnail");
    expect(d.end.image).toBe("lib/C01/end-thumbnail.jpg");
    const last = d.layouts[d.layouts.length - 1];
    expect(last).toMatchObject({ layout: "card", moment: "end", to: d.durationInFrames });
    expect(last.from).toBe(d.end.from);
    expect(d.hook.to).toBeLessThanOrEqual(d.end.from);
    const geo = geometryChecks(d, look, 2);
    for (const name of ["safe box", "face never covered", "nothing see-through over the face", "no empty moments"]) {
      expect(geo.find((g) => g.name.startsWith(name))?.pass, name).toBe(true);
    }
    expect(keyFrames(d).some((k) => k.label === "end card")).toBe(true);
    expect(layoutReport(d).some((l) => l.startsWith("end card"))).toBe(true);
  });
  it("fails a thumbnail ending with no image", () => {
    expect(run(plan(), null).problems.some((x) => x.level === "error" && /thumbnail image/.test(x.what))).toBe(true);
  });
  it("warns when the plan's ending differs from the workspace's", () => {
    const p = plan();
    p.end = { mode: "cta", line: "Watch the full video" };
    expect(run(p, null, { mode: "thumbnail", from: "shorts notes" }).problems.some((x) => /shorts notes ask for a thumbnail ending/.test(x.what))).toBe(true);
    expect(run({ ...p, end: { mode: "loop" } }, null, { mode: "loop", from: "default" }).problems.some((x) => /ask for/.test(x.what))).toBe(false);
  });
});

describe("the reviewer's stills sheet", () => {
  it("is the newest sheet only", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "stills-"));
    const put = (n: string, t: number) => {
      fs.writeFileSync(path.join(dir, n), "x");
      fs.utimesSync(path.join(dir, n), t, t);
    };
    put("sheet-v1.jpg", 1000);
    put("sheet-v3.jpg", 3000);
    put("sheet-C04-build.jpg", 2000);
    fs.mkdirSync(path.join(dir, "v3"));
    expect(newestSheet(dir)).toBe(path.join(dir, "sheet-v3.jpg"));
    expect(newestSheet(path.join(dir, "none"))).toBeNull();
  });
});

describe("the settings template", () => {
  it("documents the ending keys and loads as settings", async () => {
    const { SKILL } = await import("../util");
    const { loadSettings } = await import("../workspace");
    const f = path.join(SKILL, "templates", "shorts-settings.json");
    const raw = JSON.parse(fs.readFileSync(f, "utf8"));
    expect(Object.keys(raw.end)).toEqual(expect.arrayContaining(["mode", "thumbnail", "line"]));
    const s = loadSettings({ root: null, settings: f });
    expect(endPreference(s, null)).toEqual({ mode: "note", from: "settings" });
    const doc = fs.readFileSync(path.join(SKILL, "references", "workspace-settings.md"), "utf8");
    for (const k of ["end.mode", "end.thumbnail", "templates/shorts-settings.json"]) expect(doc).toContain(k);
  });
});
