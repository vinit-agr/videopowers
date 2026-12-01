import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { NEUTRAL, resolveLook } from "../../templates/studio/src/runtime/look";
import { duckAt, musicGainAt, musicSegments, segmentWeight, speechRegions } from "../../templates/studio/src/runtime/sound";
import type { Music, ShortData } from "../../templates/studio/src/runtime/types";
import { buildCutList, outWords } from "../cut";
import { derive, payoffSpans, Plan, propose } from "../plan";
import {
  guessRole, libraryCandidates, longVideoCandidates, moodScore, musicStemDb, newestVersions, overlap, parseCueSheet, parseRoleMap, pickMusic,
  proposeSfx, roleFiles, sfxEvents, sfxProblems, speechMargin, timeOf, versionOf,
} from "../sound";
import { DEFAULT_SETTINGS, libraryEntries, libraryKind, loadSettings, Settings } from "../workspace";
import { clipFixture, CLASSIC } from "./fixture";
import { findLongAudio } from "../sound";
import { relPosix } from "../util";

const fps = 30;
const music = (o: Partial<Music> = {}): Music => ({
  src: "m.m4a", file: "m.m4a", source: "library", mood: "", credit: "c", trim: 0, fileFrames: 0, bed: 0.1, lift: 0.16,
  fadeIn: 12, fadeOut: 15, ramp: 9, xfade: 30, speech: [[30, 90], [150, 210]], ...o,
});

describe("the music's mix", () => {
  it("joins words into speech stretches, so short gaps never lift the music", () => {
    expect(speechRegions([{ from: 0, to: 10 }, { from: 14, to: 20 }, { from: 60, to: 70 }], 18, 3)).toEqual([[0, 23], [60, 73]]);
  });
  it("ducks under the speech and lifts in a pause over the ramp, in dB", () => {
    const m = music();
    expect(duckAt(m, 50)).toBeCloseTo(0.1);
    expect(duckAt(m, 120)).toBeCloseTo(0.16);
    // down before the word starts: at the ramp's middle, half way in dB
    const mid = duckAt(m, 30 - 4.5);
    expect(20 * Math.log10(mid)).toBeCloseTo((20 * Math.log10(0.1) + 20 * Math.log10(0.16)) / 2, 1);
    expect(duckAt(music({ speech: [] }), 5)).toBeCloseTo(0.16);
  });
  it("fades in at the start and reaches silence on the last frame", () => {
    const d = { durationInFrames: 300, music: music() };
    expect(musicGainAt(d, 0)).toBeLessThan(0.02);
    expect(musicGainAt(d, 299)).toBe(0);
    expect(musicGainAt(d, 284)).toBeGreaterThan(0);
    expect(musicGainAt({ durationInFrames: 300, music: music({ fadeIn: 0 }) }, 0)).toBeCloseTo(0.16);
    expect(musicGainAt({ durationInFrames: 300, music: null }, 10)).toBe(0);
  });
  it("plays a long file once from its trim, and loops a short one with crossfades", () => {
    expect(musicSegments({ trim: 30, fileFrames: 0, xfade: 30 }, 300)).toEqual([{ from: 0, frames: 300, trim: 30, xin: 0, xout: 0 }]);
    const segs = musicSegments({ trim: 60, fileFrames: 180, xfade: 30 }, 400);
    expect(segs[0]).toEqual({ from: 0, frames: 120, trim: 60, xin: 0, xout: 30 });
    expect(segs[1]).toEqual({ from: 90, frames: 180, trim: 0, xin: 30, xout: 30 });
    const last = segs[segs.length - 1];
    expect(last.from + last.frames).toBe(400);
    expect(last.xout).toBe(0);
    // equal power: the two plays' energy adds up to about one through the crossfade
    const a = segmentWeight(segs[0], 105), b = segmentWeight(segs[1], 15);
    expect(a * a + b * b).toBeCloseTo(1, 2);
  });
});

describe("the long video's music", () => {
  it("reads a JSON cue sheet (from_s and to_s on the long video's timeline, a source's licence) and a markdown one", () => {
    const j = parseCueSheet(JSON.stringify({ cues: [
      { id: "c1", src: "audio/music/c1-v2.m4a", from_s: 0, to_s: 100.5, mood: "hook", source: { licence: "own" } },
      { file: "c2.m4a", from_s: 99, to_s: 200 },
      { src: "notes.txt", from_s: 0, to_s: 1 },
      // not a cue of this edit (an analysis of reference tracks: s and e per file)
      { file: "ref.m4a", s: 0, e: 30 },
      { file: "ref2.m4a", start_s: 99, end_s: 200 },
    ] }), "music-cues.json");
    expect(j.map((c) => [c.file, c.from, c.to, c.mood, c.credit])).toEqual([["audio/music/c1-v2.m4a", 0, 100.5, "hook", "own"], ["c2.m4a", 99, 200, "", ""]]);
    const m = parseCueSheet("# Cues\n- cue-a.mp3: 0:00-1:49 calm\n| cue-b.wav | 1:47 to 3:23 | warm |\n", "cue-sheet.md");
    expect(m.map((c) => [c.file, c.from, c.to, c.mood])).toEqual([["cue-a.mp3", 0, 109, "calm"], ["cue-b.wav", 107, 203, "warm"]]);
    expect(timeOf("1:02:03")).toBe(3723);
  });
  it("ranks the cue that played under the clip first, starting where the clip played", () => {
    const pieces = [{ cut_in: 140, cut_out: 186 }, { cut_in: 194, cut_out: 197 }];
    expect(overlap(pieces, 106, 202)).toEqual({ sec: 49, first: 140 });
    const cues = [
      { file: "a.m4a", path: "/m/a.m4a", from: 0, to: 108, mood: "hook", credit: "x", id: "a" },
      { file: "b.m4a", path: "/m/b.m4a", from: 106, to: 202, mood: "warm", credit: "", id: "b" },
    ];
    const c = longVideoCandidates(cues, ["/m/a.m4a", "/m/b.m4a", "/m/z.m4a", "/m/z-v2.m4a"], pieces, "", () => "from credits");
    expect(c[0].file).toBe("/m/b.m4a");
    expect(c[0].start_s).toBe(34);
    expect(c[0].credit).toBe("from credits");
    expect(c.map((x) => x.file)).toEqual(["/m/b.m4a", "/m/a.m4a", "/m/z-v2.m4a"]);
    expect(pickMusic(c, [], "")?.file).toBe("/m/b.m4a");
  });
  it("keeps the newest take of each cue", () => {
    expect(versionOf("m7-v3-endscreen.m4a")).toEqual({ stem: "m7-endscreen", v: 3 });
    expect(newestVersions(["/a/m1.m4a", "/a/m1-v2.m4a", "/a/m1-v3.m4a", "/a/m2.m4a"])).toEqual(["/a/m1-v3.m4a", "/a/m2.m4a"]);
  });
});

describe("the music library", () => {
  it("scores moods: the same mood, shared words, none", () => {
    expect(moodScore("warm-human", "warm-human")).toBe(1);
    expect(moodScore("calm close", "calm-close")).toBe(0.8);
    expect(moodScore("warm", "hook", "light pulse")).toBe(0);
    expect(moodScore("", "hook")).toBe(0);
  });
  it("picks in the rule order: the long video first, then a library track that fits, else nothing (generation)", () => {
    const lib = libraryCandidates([
      { file: "/l/a.mp3", id: "a", mood: "hook", tags: "", credit: "lic", duration: 80, energy: 4 },
      { file: "/l/b.mp3", id: "b", mood: "calm-close", tags: "piano", credit: "", duration: 75, energy: 2 },
    ], "calm close", () => "row note");
    expect(lib[0].file).toBe("/l/b.mp3");
    expect(lib[0].credit).toBe("row note");
    expect(pickMusic([], lib, "calm close")?.file).toBe("/l/b.mp3");
    expect(pickMusic([], lib, "tense")).toBeNull();
    const long = longVideoCandidates([], ["/m/x.m4a"], [{ cut_in: 0, cut_out: 10 }], "", () => "");
    expect(pickMusic(long, lib, "")?.file).toBe("/m/x.m4a");
  });
});

describe("sound-effect roles", () => {
  it("guesses a role from the file name, the preferred word first", () => {
    expect(guessRole("whoosh.mp3")).toBe("move");
    expect(guessRole("pop.wav")).toBe("land");
    expect(guessRole("tick.mp3")).toBe("count");
    expect(guessRole("air.mp3")).toBe("air");
    expect(guessRole("chime.wav")).toBe("close");
    expect(guessRole("whoosh-unused.mp3")).toBeNull();
    expect(guessRole("phone-ring.wav")).toBeNull();
    const f = (n: string) => ({ file: `/s/${n}`, origin: "library" as const, credit: "c" });
    const r = roleFiles([{ files: [f("countroll.mp3"), f("tick.mp3"), f("pop.mp3"), f("land.mp3")], map: {} }]);
    expect(r.count?.file).toBe("/s/tick.mp3");
    expect(r.land?.file).toBe("/s/land.mp3");
  });
  it("reads a role map (markdown or JSON) and prefers it, the long video's set first", () => {
    expect(parseRoleMap("# SFX\n- move: soft-swish.wav\n| land | thump-2.wav |\n- close -> bell.mp3\n", "sfx-map.md")).toEqual({ move: "soft-swish.wav", land: "thump-2.wav", close: "bell.mp3" });
    expect(parseRoleMap(JSON.stringify({ roles: { whoosh: "a.wav", count: ["t.wav"] } }), "sfx-map.json")).toEqual({ move: "a.wav", count: "t.wav" });
    expect(parseRoleMap(JSON.stringify({ files: [{ file: "x.wav", role: "air" }] }), "index.json")).toEqual({ air: "x.wav" });
    const long = { files: [{ file: "/v/whoosh.mp3", origin: "long-video" as const, credit: "v" }], map: {} };
    const lib = { files: [{ file: "/l/soft-swish.wav", origin: "library" as const, credit: "l" }, { file: "/l/air.wav", origin: "library" as const, credit: "l" }], map: { move: "soft-swish.wav" } };
    const r = roleFiles([long, lib]);
    expect(r.move?.file).toBe("/v/whoosh.mp3");
    expect(r.air?.file).toBe("/l/air.wav");
    expect(roleFiles([lib]).move?.file).toBe("/l/soft-swish.wav");
  });
});

describe("sound-effect rules", () => {
  const base = { fps, hookClear: 30, payoff: [[200, 230]] as [number, number][], minGapSec: 3 };
  it("keeps them soft, clear of the hook's first words and the payoff, one at a time and spaced", () => {
    expect(sfxProblems({ ...base, at: [{ frame: 60, what: "a", gain_db: -28 }, { frame: 160, what: "b", gain_db: -28 }] })).toEqual([]);
    const p = sfxProblems({ ...base, at: [
      { frame: 10, what: "hook", gain_db: -28 }, { frame: 198, what: "payoff", gain_db: -28 }, { frame: 205, what: "clash", gain_db: -10 },
      { frame: 260, what: "near", gain_db: -28 },
    ] });
    expect(p.filter((x) => x.level === "error").map((x) => x.what).join("\n")).toMatch(/hook's first words[\s\S]*payoff[\s\S]*at once/);
    expect(p.some((x) => x.level === "warn" && /soft is -32 to -24/.test(x.what))).toBe(true);
    expect(p.some((x) => x.level === "warn" && /at most about one per 3 s/.test(x.what))).toBe(true);
  });
});

describe("plans with music and sound effects", () => {
  const look = resolveLook(NEUTRAL, null, true);
  const clip = clipFixture();
  const cut = buildCutList(clip, fps, { maxPause: 0.5, keepPause: 0.3, applySync: true });
  const words = outWords(clip, cut);
  const settings: Settings = { ...CLASSIC, end: { mode: "cta", line: "Follow", sub: "", dur: 2 } };
  const run = (p: Plan, level = () => ({ integrated: -18, momentaryMax: -10 })) => derive({
    clip, plan: p, cut, words, look, settings, video: { src: "s.mp4", w: 1280, h: 720 }, publicPath: (f) => `lib/${f}`, fileExists: (f) => f !== "missing.wav",
    mediaInfo: (f) => (f.endsWith(".m4a") ? { w: 0, h: 0, duration: 6 } : null), audioLevel: level,
  });
  const base = (): Plan => ({
    ...propose(clip, settings, look), end: { mode: "cta", line: "Follow" },
    moments: [{ id: "g1", layout: "card", from: "Taste every dish", to: "5 minutes", builds: ["5 minutes"], text: ["5 minutes"], idea: "a timer" }],
    music: { file: "cue.m4a", source: "long-video", start_s: 1, mood: "warm", credit: "own" },
  });
  const errs = (p: Plan) => run(p).problems.filter((x) => x.level === "error").map((x) => x.what).join("\n");
  const warns = (p: Plan) => run(p).problems.filter((x) => x.level === "warn").map((x) => x.what).join("\n");

  it("sets the music under the speech from the file's measured loudness, and loops a short file", () => {
    const { data, problems } = run(base());
    expect(problems.filter((x) => x.level === "error")).toEqual([]);
    const m = data.music!;
    // -14 LUFS speech, 20 dB under: -34; the file measures -18, so -16 dB of gain; the lift 4 dB more
    expect(20 * Math.log10(m.bed)).toBeCloseTo(-16, 1);
    expect(20 * Math.log10(m.lift)).toBeCloseTo(-12, 1);
    expect(m.trim).toBe(30);
    expect(m.fileFrames).toBe(180);
    expect(m.fadeOut).toBe(15);
    expect(m.speech.length).toBeGreaterThan(0);
    expect(warns(base())).toMatch(/loops back/);
  });
  it("lints the music: one track, its file, its credit, a generated track's OK", () => {
    expect(warns({ ...base(), music: null })).toMatch(/music: none/);
    expect(errs({ ...base(), music: [base().music!, base().music!] as any })).toMatch(/exactly one track/);
    expect(errs({ ...base(), music: { ...base().music!, credit: "" } })).toMatch(/no credit/);
    expect(errs({ ...base(), music: { ...base().music!, source: "generated" } })).toMatch(/approved_by/);
    expect(errs({ ...base(), music: { ...base().music!, source: "generated", approved_by: "user" } })).toBe("");
    expect(warns({ ...base(), music: { ...base().music!, gain_db: -10 } })).toMatch(/aim for 18 to 22/);
  });
  it("places sound effects on events and phrases, at a level under the speech, by the rules", () => {
    const p: Plan = { ...base(), sfx: [
      { file: "whoosh.wav", on: "move", role: "move", credit: "own" },
      { file: "chime.wav", on: "close", role: "close", credit: "own" },
    ] };
    const { data, problems } = run(p);
    expect(problems.filter((x) => x.level === "error")).toEqual([]);
    expect(data.sfx.map((x) => x.role)).toEqual(["move", "close"]);
    expect(data.sfx[0].at).toBe(data.layouts.find((l) => l.layout === "card")!.from);
    expect(data.sfx[1].at).toBe(data.end.from);
    // -14 speech, -28 under, the file's loudest 400 ms at -10: -32 dB
    expect(20 * Math.log10(data.sfx[0].volume)).toBeCloseTo(-32, 1);
    expect(errs({ ...base(), sfx: [{ file: "a.wav", on: "nowhere", credit: "c" }] })).toMatch(/not an event/);
    expect(errs({ ...base(), sfx: [{ file: "a.wav", at: "Most cooks", credit: "c" }] })).toMatch(/hook's first words/);
    expect(errs({ ...base(), sfx: [{ file: "a.wav", at: "every guest", credit: "c" }] })).toMatch(/payoff/);
    expect(errs({ ...base(), sfx: [{ file: "missing.wav", on: "move", credit: "" }] })).toMatch(/missing[\s\S]*no credit/);
  });
  it("proposes the structure's sound effects and thins them by the rules", () => {
    const { data } = run({ ...base(), sfx: [] });
    const f = (n: string) => ({ file: n, origin: "library" as const, credit: "c" });
    const files = { move: f("whoosh.wav"), land: f("land.wav"), count: f("tick.wav"), air: f("air.wav"), close: f("chime.wav") };
    const ev = sfxEvents(data);
    expect(Object.keys(ev)).toEqual(expect.arrayContaining(["move", "g1", "g1.out", "close"]));
    const list = proposeSfx(data, files, { payoff: payoffSpans(data.words, clip.brief.payoff_words || []), minGapSec: 3, gainDb: -18 });
    expect(list.map((x) => x.role)).toContain("move");
    // the classic first moment opens on the move's cut: no second sound there
    expect(list.filter((x) => x.on === "g1")).toEqual([]);
    const frames = list.map((x) => ev[x.on!]);
    for (let i = 1; i < frames.length; i++) expect(frames[i] - frames[i - 1]).toBeGreaterThanOrEqual(90);
    // a plan with the proposal passes its own rules
    expect(errs({ ...base(), sfx: list })).toBe("");
    expect(proposeSfx(data, {}, { payoff: [], minGapSec: 3, gainDb: -18 })).toEqual([]);
  });
  it("measures the speech over the music stem through the same curve", () => {
    const d = { durationInFrames: 60, fps, music: music({ speech: [[0, 60]], fadeIn: 0, fadeOut: 0, bed: 0.1, lift: 0.1 }) } as unknown as ShortData;
    const stem = musicStemDb(new Array(100).fill(-20), 0.1, d);
    expect(stem.length).toBe(20);
    expect(stem[5]).toBeCloseTo(-40, 1);
    const r = speechMargin(new Array(20).fill(-16), stem, [{ from: 0, to: 60 }], fps, 0.1)!;
    expect(r.margin).toBeCloseTo(24, 0);
  });
});

describe("the libraries file's music and sound-effect rows", () => {
  it("reads labels, kinds and notes, with a path followed by words in brackets", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "libs-"));
    for (const d of ["assets/music", "assets/sfx", "media/broll"]) fs.mkdirSync(path.join(root, d), { recursive: true });
    const lib = path.join(root, "libraries.md");
    fs.writeFileSync(lib, ["# Libraries", "", "| What | Where | Licence |", "|---|---|---|",
      "| music | assets/music (index.json, cue map) | own tracks |", "| SFX set | assets/sfx | licensed set |", "", "- B-roll: `media/broll`", "| earlier projects | the latest folder | reuse |"].join("\n"));
    const e = libraryEntries(lib, root);
    expect(e.map((x) => [relPosix(root, x.path), x.kind, x.note])).toEqual([["assets/music", "music", "own tracks"], ["assets/sfx", "sfx", "licensed set"], ["media/broll", "broll", ""]]);
    expect(libraryKind("Sound effects")).toBe("sfx");
    expect(libraryKind("logos")).toBe("other");
  });
  it("has sound settings with defaults and limits", () => {
    expect(DEFAULT_SETTINGS.sound).toEqual({ music_db: -20, music_lift_db: 4, music_fade_in_s: 0.4, sfx_db: -28, sfx_min_gap_s: 3, sfx: true });
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "set-"));
    fs.writeFileSync(path.join(root, "s.json"), JSON.stringify({ sound: { music_db: 3, music_fade_in_s: 9, sfx: false } }));
    const s = loadSettings({ root, settings: path.join(root, "s.json") });
    expect(s.sound.music_db).toBe(-6);
    expect(s.sound.music_fade_in_s).toBe(2);
    expect(s.sound.sfx).toBe(false);
  });
});

describe("finding the long video's own music", () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "long-audio-"));
  const put = (rel: string, text = "x") => { fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true }); fs.writeFileSync(path.join(root, rel), text); };
  put("assets/music/cue-1.m4a");
  put("assets/music/reference/other-creator/cues/track.m4a");
  put("assets/music/reference/other-creator/cues.json", JSON.stringify({ cues: [{ file: "track.m4a", s: 0, e: 10 }] }));
  put("assets/refs/music/ref.m4a");
  put("edit/music-cues.json", JSON.stringify({ cues: [{ file: "../assets/music/cue-1.m4a", from_s: 0, to_s: 60 }] }));
  put("own/music/own.m4a");
  put("own/sfx/whoosh.wav");
  it("skips reference, refs, inspiration and auditions folders", () => {
    const la = findLongAudio(root);
    expect(la.musicDirs.map((d) => relPosix(root, d)).sort()).toEqual(["assets/music", "own/music"]);
    expect(la.cueSheets.map((d) => relPosix(root, d))).toEqual(["edit/music-cues.json"]);
  });
  it("uses only --music-dir when it is given (and only --sfx-dir for sound effects)", () => {
    const la = findLongAudio(root, [], path.join(root, "own", "music"), null);
    expect(la.musicDirs.map((d) => relPosix(root, d))).toEqual(["own/music"]);
    expect(la.cueSheets).toEqual([]);
    expect(la.sfxDirs.map((d) => relPosix(root, d))).toEqual(["own/sfx"]);
  });
});
