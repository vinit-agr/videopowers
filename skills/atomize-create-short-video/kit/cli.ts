#!/usr/bin/env tsx
/**
 * atomize-create-short-video toolkit. Run from anywhere with absolute paths:
 *
 *   pnpm --dir <skill> mk <command> <SH> [options]
 *
 * SH is the finder's output folder (<video>/shorts, or the `into` folder). Everything the maker writes goes in
 * SH/maker/ (SH/maker-test/ for a test run), except its section of the review page.
 *
 *   look      preview a style package before any clip is approved: mk look <package> [--out DIR] [--studio DIR]
 *             (a hook frame, a stack frame and a swatch board in one sheet)
 *   start     check the approval and inputs, set up the studio and the look      --only C01,C04 --test --workspace DIR --footage FILE --no-stills --update
 *             --music-dir DIR, --sfx-dir DIR (the long video's own music and sound effects, when not found in its folder)
 *             --thumbnail FILE (the long video's thumbnail for a thumbnail ending, kept for this run)
 *             (--no-stills on a run that started with the stills stop needs the user's words: --by NAME --note "...")
 *   cut       cut each clip frame-exact with the lip-sync shifts, pauses tightened, join edges on the measured quiet,
 *             fitted fades, a dissolve at each join (maker.join), a clear frame over short black, loudness
 *   joins     a joins-only listening file per short (MK/<id>/joins.m4a)
 *   plan      write the proposal MK/<id>/plan.json (never over an existing one; --fresh to replace) and MK/<id>/words.md
 *             (--fresh after drafts is a rebuild: the user's OK on its stills starts a new series with its own fix rounds)
 *   apply     lint the plan and write the short into the studio (data.json, graphics stub, registry)   --accept captions,hook
 *   stills    the stills sheet per short at every key moment, plus the fill and panel checks   --tag NAME (default: the next vN)
 *             --approved --by NAME --note "<the user's words>" records the user's OK on the newest sheet (or --tag's)
 *   draft     render a 720x1280 draft, measure it, run every check              --background (log: MK/draft-run.log)
 *             --user-fix "<note>" --by NAME (a fix the user asked for after the fix rounds: recorded, rendered, checked)
 *             --force --by NAME --note "<the user's words>" (past the fix rounds, only when the user allows it)
 *   check     run the checks again on the newest draft or final                 --file F
 *   final     render 1080x1920 from the source footage, check, captions file, post scaffold
 *             --force --by NAME --note "<the user's words>" (without a passing review, only when the user allows it)
 *   post      write the post scaffold, or --lint the filled post texts
 *   credits   write MK/final/credits.md
 *   page      add the shorts to the review page
 *   handover  final checks of everything, credits, page, the used-clips list
 *   status    what is done per short
 *   libraries list the b-roll and sound files the workspace offers, with their tags   --frames (a frame and a strip over the clip, to look at)
 *   music     the music candidates per short in the rule order (the long video's own music, the library by mood,
 *             else generation with the user's OK)   --mood NAME  --set [N] (write the first, or the N-th, into plan.json)
 *   sfx       the sound effects the structure asks for (move, land, count, air, close), thinned by the rules
 *             --set (write them into plan.json, replacing its sfx)
 *
 * Common: --ids C01,C04 limits a command to some shorts.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { CANVAS, DRAFT_SCALE, END, JOINS, LAYOUT, LIMITS, SOUND, STACK } from "../templates/studio/src/runtime/defaults";
import { stackPlacement, stretchMoments } from "../templates/studio/src/runtime/geometry";
import type { Look } from "../templates/studio/src/runtime/look";
import type { ShortData } from "../templates/studio/src/runtime/types";
import { srt } from "./captions";
import { balanceResult, bigTextResult, faintResult, namedResult, speakerBlackResult, textPadResult, objectResult, captionChecks, fileChecks, geometryChecks, numberChecks, openFrames, openResult, phraseResult, placeholderCheck, Result, summary, syncCheck, textSizeResult, usageResult, countResult } from "./checks";
import { blackRuns, buildCutList, CutList, cutClip, dissolveFrames, EdgeReport, endTail, joinFades, nextSound, outWords, OutWord, planHolds, snapEdges, sourceExcerpt, Tail } from "./cut";
import { checkApproval, Clip, clipFolder, longWords, nextWordStart, pictureSource, readClip } from "./finder";
import { blobs, contactSheet, contentBox, EAR_WEIGHT, edgesTouched, encoderName, extractFrame, frameLumas, hexToRgb, joinsAudio, loudnessStats, needTools, normalizeLoudness, occupancy, probe, solidShare, soundLevels, videoSheet } from "./media";
import { ACCEPTABLE, derive, payoffSpans, Plan, planPath, ProblemKind, propose, readPlan, stalePlan } from "./plan";
import { creditsMd, CreditLine, fontNames, lintPost, postScaffold } from "./post";
import { buildPage, PageShort } from "./page";
import { carrySheets, forgetCarried, keyFrames, layoutReport, newestSheet, nextStillsTag, sheetMadeMs } from "./sheet";
import { checkPackage, installStyle, loadLook, remotionMismatch, StyleInfo } from "./style";
import { graphicsKeys, graphicsMismatch, installStudio, renderStills, renderVideo, setupStudio, StillJob, typecheck, withRenderLock, writeShort } from "./studio";
import { claimDraftRun, handDraftRun, isDraftChild, liveDraftOwner, releaseDraftRun } from "./draftlock";
import { approvalBy, userWords, approvalProblem, approveStills, stillsGateProblem, pickRun, mergeState, cutSourceChange, draftLimit, finalGate, nextSeries, reviewsSince, rotateLog, roundsUsed, Series, StillsOk, stripFilter, stripPlan } from "./runstate";
import { findPython, readJson, relPosix, run, SKILL, slug, today, writeJson, writeText } from "./util";
import { creditLineFor, endPreference, findWorkspace, jsonIndexEntry, Keys, LIBRARY_INDEX, libraryEntries, libraryFolders, loadSettings, Settings, tagsFor, thumbnailFile, workspaceKeys } from "./workspace";
import { AUDIO, Cue, findLongAudio, hookClearFrame, sfxProblems, libraryCandidates, libraryTracks, LongAudio, longVideoCandidates, MusicCandidate, parseCueSheet, parseRoleMap, pickMusic, PlanMusic, PlanSfx, proposeSfx, resolveCueFile, ROLE_MAPS, ROLE_USE, roleFiles, SFX_ROLES, SfxFile, SfxRole, musicStemDb, speechMargin } from "./sound";

type State = {
  sh: string;
  mk: string;
  test: boolean;
  ids: string[];
  workspace: Keys;
  settings: Settings;
  style: StyleInfo;
  footage: string | null;
  stills_stop: boolean;
  /** Who turned the stills stop off after the run started, and their words (start --no-stills --by --note). */
  stills_off?: { by: string; note: string; date: string };
  /** Each --force the user allowed: the gate it passed and their words. */
  forced?: { id: string; cmd: string; why: string; by: string; note: string; date: string }[];
  started: string;
  rounds: Record<string, number>;
  /** Fixes the user asked for after the fix rounds, per short: the note, the date and the draft version it made. */
  user_fixes?: Record<string, { note: string; by?: string; date: string; version: number }[]>;
  /** The user's OK on each short's stills sheet (`stills --approved`). */
  stills_ok?: Record<string, StillsOk>;
  /** Each short's rebuild series (started by the user's OK on new stills after drafts): its fix rounds count from `base`. */
  series?: Record<string, Series>;
  /** The long video's thumbnail given to `start --thumbnail` (for a thumbnail ending), before the settings' end.thumbnail. */
  thumbnail?: string | null;
  /** The long video's own music and sound-effect folders given to `start --music-dir` / `--sfx-dir` (else found in its folder). */
  music_dir?: string | null;
  sfx_dir?: string | null;
};

// ---------------------------------------------------------------- args

function parseArgs(argv: string[]) {
  const pos: string[] = [];
  const flags: Record<string, string | boolean> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const [k, v] = a.slice(2).split("=");
      if (v !== undefined) flags[k] = v;
      else if (argv[i + 1] && !argv[i + 1].startsWith("--") && !["test", "no-stills", "update", "force", "fresh", "lint", "background", "frames", "approved"].includes(k)) flags[k] = argv[++i];
      else flags[k] = true;
    } else pos.push(a);
  }
  return { pos, flags };
}

const list = (v: unknown) => (typeof v === "string" ? v.split(",").map((x) => x.trim()).filter(Boolean) : []);
const say = (s = "") => process.stdout.write(s + "\n");

function mkDir(sh: string, test: boolean) {
  return path.join(sh, test ? "maker-test" : "maker");
}

function loadState(sh: string, test?: boolean): State {
  const has = (t: boolean) => fs.existsSync(path.join(mkDir(sh, t), "state.json"));
  const pick = pickRun(test, has(false), has(true));
  if (pick.note) say(pick.note);
  if (pick.test === null) throw new Error(`no maker run in ${sh}${test ? " (test run)" : ""}: run \`start${test ? " --test" : ""}\` first`);
  const f = path.join(mkDir(sh, pick.test), "state.json");
  const st = readJson<State>(f);
  loaded.set(st, JSON.parse(JSON.stringify(st)));
  return refreshWorkspace(st);
}

/** Each state as it was read: a long run (a background draft) saves only what it changed itself. */
const loaded = new WeakMap<object, State>();


/**
 * Every command reads the workspace's `## Shorts` keys and the settings file again, so an edit there counts
 * without running `start` again. Only a new or changed style package needs `start` (it is installed in the studio).
 */
function refreshWorkspace(st: State): State {
  const root = st.workspace?.root;
  if (!root || !fs.existsSync(path.join(root, "videopowers.md"))) return st;
  const keys = workspaceKeys(root);
  if ((keys.style_package || null) !== (st.workspace.style_package || null)) {
    say(`note: the style package in videopowers.md changed (${keys.style_package ?? "none"}): run start again to install it`);
    keys.style_package = st.workspace.style_package;
  }
  const changed = JSON.stringify(keys) !== JSON.stringify(st.workspace);
  st.workspace = keys;
  st.settings = loadSettings(keys);
  if (changed) saveState(st);
  return st;
}

const saveState = (st: State) => {
  const f = path.join(st.mk, "state.json");
  const disk = fs.existsSync(f) ? readJson<State>(f) : null;
  const out = mergeState(st, loaded.get(st), disk);
  Object.assign(st, out);
  writeJson(f, out);
  loaded.set(st, JSON.parse(JSON.stringify(out)));
};
const studioOf = (st: State) => path.join(st.mk, "studio");
const idsOf = (st: State, flags: Record<string, unknown>) => {
  const want = list(flags.ids);
  const bad = want.filter((x) => !st.ids.includes(x));
  if (bad.length) throw new Error(`not in this run: ${bad.join(", ")} (run has ${st.ids.join(", ")})`);
  return want.length ? want : st.ids;
};
const lookOf = (st: State): Look => readJson<Look>(path.join(st.mk, "look.json"));

/** The ending the workspace asks for: the settings' end.mode, else the shorts notes, else the note. */
const endWanted = (st: State) => {
  const f = st.workspace.notes;
  return endPreference(st.settings, f && fs.existsSync(f) ? fs.readFileSync(f, "utf8") : null);
};

/** The long video's thumbnail (start --thumbnail, else the settings' end.thumbnail), or null. */
const thumbOf = (st: State) => (st.thumbnail && fs.existsSync(st.thumbnail) ? st.thumbnail
  : thumbnailFile(st.settings, st.workspace.root ?? null));

// ---------------------------------------------------------------- start

async function cmdStart(sh: string, flags: Record<string, string | boolean>) {
  const missing = needTools();
  if (missing.length) throw new Error(`needs ${missing.join(" and ")} on PATH`);
  const test = Boolean(flags.test);
  const ap = checkApproval(sh);
  if (!ap.ok) {
    for (const p of ap.problems) say(`stop: ${p}`);
    process.exitCode = 1;
    return;
  }
  const only = list(flags.only);
  const notPicked = only.filter((x) => !ap.index.picks.includes(x));
  if (notPicked.length) throw new Error(`not approved picks: ${notPicked.join(", ")} (picks: ${ap.index.picks.join(", ")})`);
  // an earlier start's workspace, footage and shorts hold over a re-run (start --update must never fall back to
  // the neutral look, nor widen the run to every pick)
  const earlier = readJson<any>(path.join(mkDir(sh, test), "state.json"), null);
  // a re-run rewrites the studio and state.json, which a background draft is rendering from
  const bg = draftRunningIn(mkDir(sh, test));
  if (bg) throw new Error(`${bg}: \`start\` waits until it ends (the log ends with "draft run finished"; \`mk status SH\` shows it)`);
  // the stills stop is set when the run starts; turning it off later needs the user's words, recorded
  const stopWasOn = Boolean(earlier) && earlier.stills_stop !== false;
  let stillsOff: { by: string; note: string; date: string } | undefined = earlier?.stills_off;
  if (flags["no-stills"] && stopWasOn) {
    stillsOff = { ...userWords(flags.by, flags.note, "start --no-stills on a run that has the stills stop on"), date: today() };
  }
  const kept = !only.length && Array.isArray(earlier?.ids) ? earlier.ids.filter((x: string) => ap.index.picks.includes(x)) : [];
  let ids = only.length ? only : kept.length ? kept : ap.index.picks;
  if (test && !only.length && !kept.length) ids = ids.slice(0, 1);
  if (kept.length && kept.length < ap.index.picks.length) say(`keeps the earlier run's shorts: ${kept.join(", ")} (--only names others)`);

  const inputs = readJson<any>(path.join(sh, "inputs.json"), {});
  const wsRoot = typeof flags.workspace === "string" ? path.resolve(flags.workspace)
    : inputs?.workspace?.root || earlier?.workspace?.root || findWorkspace(sh);
  if (typeof flags.workspace === "string" && !fs.existsSync(path.join(wsRoot, "videopowers.md"))) throw new Error(`no videopowers.md in ${wsRoot}`);
  const keys = workspaceKeys(wsRoot || null);
  const settings = loadSettings(keys);
  const pkg = keys.style_package || null;
  if (pkg) {
    const bad = checkPackage(pkg);
    if (bad.length) throw new Error(bad.join("\n"));
  }
  const footage = typeof flags.footage === "string" ? path.resolve(flags.footage) : earlier?.footage ?? null;
  if (footage && !fs.existsSync(footage)) throw new Error(`no file ${footage}`);
  const thumbnail = typeof flags.thumbnail === "string" ? path.resolve(flags.thumbnail) : earlier?.thumbnail ?? null;
  if (thumbnail && !fs.existsSync(thumbnail)) throw new Error(`no file ${thumbnail}`);
  const musicDir = typeof flags["music-dir"] === "string" ? path.resolve(flags["music-dir"]) : earlier?.music_dir ?? null;
  if (musicDir && !fs.existsSync(musicDir)) throw new Error(`no folder ${musicDir}`);
  const sfxDir = typeof flags["sfx-dir"] === "string" ? path.resolve(flags["sfx-dir"]) : earlier?.sfx_dir ?? null;
  if (sfxDir && !fs.existsSync(sfxDir)) throw new Error(`no folder ${sfxDir}`);

  const mk = mkDir(sh, test);
  fs.mkdirSync(mk, { recursive: true });
  const studio = path.join(mk, "studio");
  const { created } = setupStudio(studio, Boolean(flags.update));
  const style = installStyle(studio, pkg);
  say(created ? `studio: ${studio} (new; installing packages)` : `studio: ${studio}`);
  if (pkg) for (const m of remotionMismatch(pkg, studio)) say(`warn: the style package was written for another Remotion: ${m}; its fonts and parts run on the studio's version, so check the look sheet (mk look)`);
  installStudio(studio);
  const look = await loadLook(studio, style);
  writeJson(path.join(mk, "look.json"), look);

  const prev = fs.existsSync(path.join(mk, "state.json")) ? readJson<State>(path.join(mk, "state.json")) : null;
  const st: State = {
    sh, mk, test, ids, workspace: keys, settings, style, footage,
    // on a run that has the stop on, only --no-stills with the user's words (above) turns it off, not a settings
    // change; a stop the user turned off stays off; otherwise the flag and the settings decide, as on a first start
    stills_stop: stopWasOn ? !flags["no-stills"] : earlier?.stills_off ? false : !flags["no-stills"] && settings.maker.stills_stop !== false,
    stills_off: stillsOff,
    started: prev?.started || today(), rounds: prev?.rounds || {}, user_fixes: prev?.user_fixes || {},
    stills_ok: prev?.stills_ok || {}, series: prev?.series || {}, forced: prev?.forced || [], thumbnail, music_dir: musicDir, sfx_dir: sfxDir,
  };
  saveState(st);
  if (stillsOff && stillsOff !== earlier?.stills_off) logUserWords(st, "all", `stills stop turned off by ${stillsOff.by}: ${stillsOff.note}`);
  if (!stopWasOn && earlier?.stills_off) say(`stills stop: stays off (turned off by ${earlier.stills_off.by} on ${earlier.stills_off.date})`);
  if (stopWasOn && st.stills_stop && settings.maker.stills_stop === false) say(`note: the settings turn the stills stop off, but this run started with it on: it stays on (only the user can turn it off: start --no-stills --by "<their name>" --note "<their words>")`);

  say(`approved: ${ap.index.approved!.by} ${ap.index.approved!.date}; making ${ids.join(", ")}${test ? " (test run)" : ""}`);
  say(`workspace: ${keys.root ?? "none (neutral defaults)"}`);
  say(`look: ${style.neutral ? "plain neutral (no style package)" : `style package ${style.name}${style.extras.length ? ` (also exports ${style.extras.join(", ")})` : ""}`}`);
  const ew = endWanted(st);
  const thumb = thumbOf(st);
  say(`stills stop: ${st.stills_stop ? "on" : "off"}; end: ${ew.mode} (from the ${ew.from === "default" ? "default: no end.mode in the settings and no ending in the shorts notes" : ew.from})` +
    `${ew.mode === "thumbnail" ? `, thumbnail ${thumb ?? "NOT FOUND: set end.thumbnail in the settings"}` : ""}; encoder for ffmpeg: ${encoderName()}`);
  for (const id of ids) {
    const c = readClip(sh, id);
    const pic = pictureSource(c, footage);
    const p = probe(pic.file);
    say(`${id}: ${c.duration_s} s, ${c.pieces.length} piece(s), ${c.sync?.length || 0} lip-sync stretch(es), picture from the ${pic.kind} (${p.width}x${p.height} ${p.fps} fps)`);
    if (!p.audio) say(`  sound: ${path.basename(pic.file)} has no audio stream, so the sound comes from ${c.sources.video || "the long video"} (on the same timeline)`);
    if (settings.maker.structure === "stack" && p.width && p.height) {
      const sp = stackPlacement({ w: p.width, h: p.height }, { x: c.face?.x ?? 0.5, y: c.face?.y ?? 0.4 });
      say(sp.fits ? `  stack: frames the face (zoom ${sp.zoom}, top pad ${sp.pad} px)` : `  stack: CANNOT frame this face (y ${c.face?.y} of the frame, too low): mk plan proposes the classic structure for this short`);
    }
    // a cut made before a skill update or a new --footage keeps its old files until cut runs again
    const madeFrom = readJson<any>(cutPaths(st, id).json, null as any);
    if (madeFrom?.picture && madeFrom?.audio) {
      const change = cutSourceChange(madeFrom, { picture: pic.file, audio: p.audio ? pic.file : String(c.sources.video || "") });
      for (const line of change) say(`  note: ${line}: run cut and joins again for ${id}, then apply`);
    }
    if (madeFrom?.list && !madeFrom.list.end) say(`  note: the cut ends on the last word (made before the close): run cut and joins again for ${id}, then apply`);
    if (p.height < 1080) {
      const bigger = largerVideo(pic.file, p.height);
      say(`  note: the picture is ${p.height}p; the 1080x1920 final will be upscaled. Pass --footage with the full-size clean footage for a sharper final` +
        (bigger ? `: ${bigger.file} (${bigger.w}x${bigger.h}) in the same folder may be it (check it is on the same timeline)` : "."));
    }
  }
  for (const k of ["notes", "feedback_log"]) if (keys[k]) say(`read before planning: ${keys[k]}`);
  if (keys.libraries) say(`libraries: ${keys.libraries} (b-roll and sound; mk libraries lists them with their tags)`);
  if (keys.video_service) say(`video service: ${keys.video_service} (generated b-roll only with the user's OK on the cost)`);
  const la = longAudio(st);
  say(`music: the long video's own: ${la.musicDirs.length ? la.musicDirs.join(", ") : "none found (start --music-dir names it)"}` +
    `${la.cueSheets.length ? `; cue sheets: ${la.cueSheets.join(", ")}` : ""}; library: ${libsOf(st, "music").map((e) => e.path).join(", ") || "none (a music row in the libraries file)"}` +
    `${keys.music_service ? `; music service: ${keys.music_service} (only with the user's OK on the price)` : ""}`);
  say(`sound effects: the long video's own: ${la.sfxDirs.length ? la.sfxDirs.join(", ") : "none found (start --sfx-dir names it)"}; set: ${libsOf(st, "sfx").map((e) => e.path).join(", ") || "none (an sfx row in the libraries file)"}`);
  say(`next: cut`);
}

/** The tallest other video in the same folder as `file` that is taller than `height` (at most 12 probed), or null. */
function largerVideo(file: string, height: number): { file: string; w: number; h: number } | null {
  const dir = path.dirname(file);
  let best: { file: string; w: number; h: number } | null = null;
  const names = fs.existsSync(dir) ? fs.readdirSync(dir).filter((n) => /\.(mp4|mov|mkv|webm)$/i.test(n) && path.join(dir, n) !== file).slice(0, 12) : [];
  for (const n of names) {
    try {
      const q = probe(path.join(dir, n));
      if (q.height > height && (!best || q.height > best.h)) best = { file: path.join(dir, n), w: q.width, h: q.height };
    } catch {
      // not a readable video
    }
  }
  return best;
}

// ---------------------------------------------------------------- cut, joins

function cutPaths(st: State, id: string) {
  return { video: path.join(studioOf(st), "public", "shorts", id, "speaker.mp4"), json: path.join(st.mk, id, "cut.json") };
}

type CutRecord = {
  list: CutList; picture: string; audio: string; kind: string; words: OutWord[]; size: { w: number; h: number }; hash: string;
  /** The stream-copied source stretch the final reads (public path), and the source time of its first frame. */
  source?: { src: string; start: number; w: number; h: number } | null;
  /** Why the final does not read the source (null source): said by `final`. */
  source_why?: string;
  /** The picture holds (a join's dissolve, a clear frame over black), drawn by the runtime in every render. */
  holds?: ShortData["holds"];
  /** The join edges moved onto the quiet, and those still cut mid-sound. */
  edges?: EdgeReport[];
  /** Black stretches in the speaker's footage too long to hold (frames on the short's timeline). */
  black?: [number, number][];
};

function cmdCut(st: State, flags: Record<string, unknown>) {
  for (const id of idsOf(st, flags)) {
    const clip = readClip(st.sh, id);
    const pic = pictureSource(clip, st.footage);
    const fps = CANVAS.fps;
    const pp = probe(pic.file);
    const audio = pp.audio ? pic.file : (clip.sources.video as string);
    const tail = tailFor(st, clip, audio, pp.duration);
    let list = buildCutList(clip, fps, { maxPause: st.settings.maker.max_pause_s, keepPause: st.settings.maker.keep_pause_s, applySync: pic.kind === "footage", tail });
    // every join's edges onto the measured quiet near the word edge, and a fade that fits each edge
    let edges: EdgeReport[] = [];
    let fades: number | { in: number; out: number }[] = st.settings.maker.join_fade_s ?? JOINS.quietFadeSec;
    if (list.joins.length && audio && fs.existsSync(audio)) {
      const t0 = Math.max(0, Math.min(...list.spans.map((x) => x.a)) / fps - 0.6);
      const t1 = Math.max(...list.spans.map((x) => x.b)) / fps + 0.6;
      const db = soundLevels(audio, t0, t1 - t0);
      if (db) {
        const lv = { t0, step: 0.01, db };
        const sn = snapEdges(list, lv, longWords(clip, st.sh) ?? clip.words);
        list = sn.list;
        edges = sn.edges;
        fades = joinFades(list, lv, st.settings.maker.join_fade_s);
      }
    }
    const out = cutPaths(st, id);
    cutClip(list, pic.file, audio, out.video, { lufs: st.settings.audio.lufs, tp: st.settings.audio.true_peak }, fades, st.settings.end.sound_fade_s ?? END.soundFadeSec);
    const words = outWords(clip, list);
    const op = probe(out.video);
    // the picture holds: a dissolve at each join (the outgoing frame held), a clear frame over a short black stretch
    const hp = planHolds(list.joins, frameLumas(out.video), fps, dissolveFrames(st.settings.maker.join));
    const holdDir = path.join(studioOf(st), "public", "shorts", id, "holds");
    fs.rmSync(holdDir, { recursive: true, force: true });
    const holds = hp.holds.map((h) => {
      const name = `hold-${h.frame}.jpg`;
      if (!fs.existsSync(path.join(holdDir, name))) extractFrame(out.video, h.frame, path.join(holdDir, name));
      return { from: h.from, to: h.to, src: `shorts/${id}/holds/${name}`, fade: h.fade };
    });
    // the final reads the source itself when it is at least as tall as the frame (no upscale): one encode from source
    let source: CutRecord["source"] = null;
    let sourceWhy = "";
    if (pp.height >= CANVAS.h) {
      try {
        const ext = path.extname(pic.file).toLowerCase() || ".mp4";
        const file = path.join(studioOf(st), "public", "shorts", id, `source${ext}`);
        const x = sourceExcerpt(list, pic.file, file);
        if (Math.abs(x.w / x.h - op.width / op.height) < 0.01) source = { src: `shorts/${id}/source${ext}`, start: x.start, w: x.w, h: x.h };
        else sourceWhy = `the source stretch's shape (${x.w}x${x.h}) differs from the cut's (${op.width}x${op.height})`;
      } catch (e) {
        sourceWhy = `the source stretch could not be taken (${e instanceof Error ? e.message.split("\n")[0] : e})`;
        say(`${id}: note: no source stretch for the final: ${sourceWhy}; the final renders from the cut`);
      }
    } else sourceWhy = `the source footage is ${pp.height} px tall, under the frame's ${CANVAS.h}`;
    const rec: CutRecord = { list, picture: pic.file, audio, kind: pic.kind, words, size: { w: op.width, h: op.height }, hash: clip.hash, source,
      ...(source ? {} : { source_why: sourceWhy }), holds, edges, black: hp.long };
    writeJson(out.json, rec);
    const tightened = list.spans.filter((s) => s.before === "pause").length;
    const piecesSec = clip.pieces.reduce((n, p) => n + (p.cut_out - p.cut_in), 0);
    say(`${id}: short ${(list.frames / fps).toFixed(2)} s (pieces ${piecesSec.toFixed(2)} s with their margins, card says ${clip.duration_s} s of speech), ` +
      `${list.spans.length} span(s), ${tightened} pause(s) tightened, ${list.joins.length} join(s), ${list.spans.filter((s) => s.shift).length} span(s) lip-sync shifted, ` +
      `picture ${op.width}x${op.height}, sound from ${audio === pic.file ? "the same file" : audio} -> ${out.video}${source ? `; the final reads the source (${source.w}x${source.h}, stream-copied)` : `; the final renders from this cut (the source is under ${CANVAS.h} px tall, lightly sharpened)`}`);
    say(`  close: ${tailLine(tail)}`);
    for (const line of joinLines(list, edges, holds, hp.long)) say(`  ${line}`);
  }
}

/** What `cut` says about the joins: edges moved onto quiet, edges still cut mid-sound, the picture holds, black left. */
function joinLines(list: CutList, edges: EdgeReport[], holds: NonNullable<ShortData["holds"]>, long: [number, number][]): string[] {
  const fps = list.fps;
  const out: string[] = [];
  const moved = edges.filter((e) => e.to !== e.from);
  const loud = edges.filter((e) => e.loud);
  const at = (e: EdgeReport) => (list.spans[e.join].out / fps).toFixed(2);
  if (list.joins.length) out.push(`joins: ${list.joins.length}; ${moved.length} edge(s) moved onto the quiet near the word (${moved.map((e) => `${e.side} at ${at(e)} s ${e.from > e.to ? "-" : "+"}${Math.abs(e.to - e.from)} fr, ${e.dbFrom} -> ${e.dbTo} dB`).join("; ") || "all already quiet"})`);
  if (loud.length) out.push(`joins still cut mid-sound (no quiet in the source there; listen in joins.m4a): ${loud.map((e) => `${e.side} edge at ${at(e)} s (${e.dbTo} dBFS)`).join(", ")}`);
  const dis = holds.filter((h) => h.fade).length;
  if (list.joins.length) out.push(dis ? `picture: a ${holds.find((h) => h.fade)!.to - holds.find((h) => h.fade)!.from}-frame dissolve at ${dis} join(s) (a hard cut during the stack's move)` : "picture: hard cuts at the joins (maker.join)");
  for (const h of holds.filter((x) => !x.fade)) out.push(`picture: the speaker's footage is black ${(h.from / fps).toFixed(2)}-${(h.to / fps).toFixed(2)} s: the nearest clear frame is held over it`);
  for (const [a, b] of long) out.push(`picture: the speaker's footage is black ${(a / fps).toFixed(2)}-${(b / fps).toFixed(2)} s, too long to hold: a stage 1 change (cut around it)`);
  return out;
}

/**
 * The tail after the clip's last word (endTail): the long video's words give the next word, the sound after the
 * last word gives the next sound (aligners often start a word early over the pause before it).
 */
function tailFor(st: State, clip: Clip, audio: string, sourceEnd: number): Tail {
  const last = clip.words[clip.words.length - 1];
  const piece = clip.pieces[clip.pieces.length - 1];
  const lastEnd = Math.min(last?.e ?? piece.end, piece.end);
  const want = st.settings.end.tail_s ?? END.tailSec;
  const guard = END.tailGuardSec;
  let sound: number | null = null;
  if (last && audio && fs.existsSync(audio)) {
    const t0 = Math.max(0, last.s);
    const db = soundLevels(audio, t0, lastEnd - t0 + END.tailMaxSec + guard + 0.3);
    if (db) sound = nextSound({ t0, step: 0.01, db }, last.s, lastEnd);
  }
  return endTail({ lastEnd, cutOut: piece.cut_out, want, guard, nextWord: nextWordStart(clip, longWords(clip, st.sh)), sound, sourceEnd: sourceEnd || undefined });
}

function tailLine(t: Tail): string {
  const why = t.by === "setting" ? "the setting (end.tail_s)"
    : t.by === "next sound" ? `the next sound in the source at ${t.next?.toFixed(2)} s (less ${END.tailGuardSec} s)`
    : t.by === "next word" ? `the next word in the long video's words file at ${t.next?.toFixed(2)} s (less ${END.tailGuardSec} s)`
    : t.by === "source end" ? "the end of the source footage"
    : "the finder's cut-out (no words file and no readable sound after the last word)";
  return `${t.tail.toFixed(2)} s of the speaker after the last word (asked ${t.wanted.toFixed(2)} s; set by ${why})${t.tail < END.settleSec ? ": the source has little room, the ending will be short" : ""}`;
}

function readCut(st: State, id: string): CutRecord {
  const f = cutPaths(st, id).json;
  if (!fs.existsSync(f)) throw new Error(`${id}: not cut yet (run cut)`);
  return readJson<CutRecord>(f);
}

function cmdJoins(st: State, flags: Record<string, unknown>) {
  for (const id of idsOf(st, flags)) {
    const cut = readCut(st, id);
    const out = path.join(st.mk, id, "joins.m4a");
    const secs = cut.list.joins.map((f) => f / cut.list.fps);
    if (!secs.length) {
      say(`${id}: no joins`);
      continue;
    }
    joinsAudio(cutPaths(st, id).video, secs, out);
    say(`${id}: ${secs.length} join(s) at ${secs.map((s) => s.toFixed(1)).join(", ")} s -> ${out}`);
  }
}

// ---------------------------------------------------------------- plan, apply

export function wordsMd(clip: Clip, words: OutWord[]): string {
  const lines = [`# ${clip.id} words on the short's timeline`, "",
    "Anchors in plan.json are phrases from here, word for word. Under each sentence: every word with its start time in seconds.", ""];
  let cur: OutWord[] = [];
  words.forEach((w, i) => {
    cur.push(w);
    const end = /[.?!]["')\]]*$/.test(w.w) || i === words.length - 1 || (words[i + 1] && words[i + 1].s - w.e > 0.6);
    if (end) {
      lines.push(`- ${cur[0].s.toFixed(2)} s: ${cur.map((x) => x.w).join(" ")}`);
      lines.push(`  - ${cur.map((x) => `${x.s.toFixed(2)} ${x.w}`).join(" | ")}`);
      cur = [];
    }
  });
  const b = clip.brief || {};
  lines.push("", "## Brief", "", `- About: ${b.about ?? ""}`, `- Key words: ${(b.key_words || []).join(", ")}`, `- Payoff words: ${(b.payoff_words || []).join(", ")}`);
  for (const m of b.graphic_moments || []) lines.push(`- Moment at "${m.words}": ${m.idea}`);
  return lines.join("\n") + "\n";
}

// ---------------------------------------------------------------- music and sound effects

const LEVELS = new Map<string, { integrated: number; momentaryMax: number } | null>();

/** The libraries rows of one kind (music, sfx); for music also a folder row whose path says music. */
const libsOf = (st: State, kind: "music" | "sfx") => libraryEntries(st.workspace.libraries, st.workspace.root)
  .filter((e) => e.kind === kind || (e.kind === "other" && (kind === "music" ? /music/i : /\bsfx\b|sound/i).test(path.basename(e.path))));

/** The long video's folder: the finder's inputs.json `video_folder`, else the folder above SH. */
const videoFolderOf = (st: State): string => {
  const inp = readJson<any>(path.join(st.sh, "inputs.json"), {});
  return typeof inp?.video_folder === "string" && fs.existsSync(inp.video_folder) ? inp.video_folder : path.dirname(st.sh);
};

let LONG: LongAudio | null = null;
/** The long video's own music, sound effects, cue sheets and credits file (start --music-dir/--sfx-dir first). */
function longAudio(st: State): LongAudio {
  if (!LONG) LONG = findLongAudio(videoFolderOf(st), [st.sh], st.music_dir, st.sfx_dir);
  return LONG;
}

/**
 * Where a sound file comes from, for the credits: its `<file>.credit.txt`, the line naming it in its folder's
 * CREDITS.md (or that file as a whole), its folder's index.json, the workspace's credits file next to the
 * libraries file, the libraries row's note, or the long video's credits file (a line naming the file or its folder). "" when none.
 */
function creditFor(st: State, file: string): string {
  const read = (f: string) => (fs.existsSync(f) ? fs.readFileSync(f, "utf8") : null);
  const short = (t: string) => (t.length > 300 ? `${t.slice(0, 297)}...` : t);
  const side = read(`${file}.credit.txt`);
  if (side?.trim()) return short(side.trim().split("\n")[0]);
  for (let d = path.dirname(file), k = 0; k < 3; d = path.dirname(d), k++) {
    const cf = read(path.join(d, "CREDITS.md"));
    if (cf) {
      const line = creditLineFor(file, cf);
      if (line) return short(line);
    }
    const j = jsonIndexEntry(file, read(path.join(d, "index.json")));
    if (j?.credit) return short(j.credit);
  }
  const lib = st.workspace.libraries;
  if (lib && fs.existsSync(lib) && fs.statSync(lib).isFile()) {
    for (const n of ["CREDITS.md", "library-credits.md"]) {
      const line = creditLineFor(file, read(path.join(path.dirname(lib), n)));
      if (line) return short(line);
    }
  }
  const row = libraryEntries(lib, st.workspace.root).find((e) => file.startsWith(e.path + path.sep) || file === e.path);
  if (row?.note) return short(`${row.label || "library"} (${row.path}): ${row.note}`);
  const la = longAudio(st);
  const lc = la.credits ? read(la.credits) : null;
  if (lc) {
    const line = creditLineFor(file, lc);
    if (line) return short(line);
    const rel = relPosix(videoFolderOf(st), path.dirname(file));
    // a line naming the folder itself ("audio/*.wav", "audio/ |"), not a file in a folder below it
    const esc = rel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const own = new RegExp(`${esc}(/\\*[^/|]*|/?\\s|/?\\||/?$)`);
    const hit = rel ? lc.split("\n").find((l) => own.test(l)) : undefined;
    if (hit) {
      const cells = hit.includes("|") ? hit.split("|").map((c) => c.trim()).filter((c) => c && !c.includes(rel)) : [hit.replace(rel, " ")];
      return short(`the long video's credits: ${cells.join("; ").replace(/[`*]/g, "").replace(/\s+/g, " ").trim()}`);
    }
  }
  return "";
}

/** The long video's cues (from its cue sheets, with their files found) and its other music files. */
function longCues(st: State): { cues: (Cue & { path: string })[]; loose: string[] } {
  const la = longAudio(st);
  const cues: (Cue & { path: string })[] = [];
  for (const sheet of la.cueSheets) {
    for (const c of parseCueSheet(fs.readFileSync(sheet, "utf8"), sheet)) {
      const p = resolveCueFile(c.file, sheet, la.musicDirs, videoFolderOf(st));
      if (p) cues.push({ ...c, path: p });
    }
  }
  const loose = la.musicDirs.flatMap((d) => fs.readdirSync(d).filter((n) => AUDIO.test(n) && !n.startsWith(".")).map((n) => path.join(d, n)));
  return { cues, loose };
}

/** The music candidates for one short, in the rule order, and the pick (null: generation is needed). */
function musicFor(st: State, id: string, mood: string): { long: MusicCandidate[]; library: MusicCandidate[]; pick: MusicCandidate | null; mood: string } {
  const clip = readClip(st.sh, id);
  const { cues, loose } = longCues(st);
  const long = longVideoCandidates(cues, loose, clip.pieces, mood, (f) => creditFor(st, f));
  const under = long.find((c) => c.under > 0);
  const wanted = mood || under?.mood || "";
  const tracks = libsOf(st, "music").flatMap((e) => libraryTracks(e.path));
  const library = libraryCandidates(tracks, wanted, (f) => creditFor(st, f));
  return { long, library, pick: pickMusic(long, library, wanted), mood: wanted };
}

const toPlanMusic = (c: MusicCandidate, mood: string): PlanMusic => ({
  file: c.file, source: c.source, start_s: c.start_s, mood: c.mood || mood, credit: c.credit, why: c.why,
});

/** A file per sound-effect role: the long video's own (short files only) first, then the workspace's set. */
function sfxRoleFiles(st: State): Partial<Record<SfxRole, SfxFile>> {
  const la = longAudio(st);
  const mapOf = (dirs: string[]) => {
    const m: Partial<Record<SfxRole, string>> = {};
    for (const d of dirs) for (const n of ROLE_MAPS) {
      const f = path.join(d, n);
      if (fs.existsSync(f)) for (const [k, v] of Object.entries(parseRoleMap(fs.readFileSync(f, "utf8"), f))) if (!m[k as SfxRole]) m[k as SfxRole] = v;
    }
    return m;
  };
  const shortAudio = (f: string) => {
    try {
      return probe(f).duration <= 8;
    } catch {
      return false;
    }
  };
  const longFiles = la.sfxDirs.flatMap((d) => fs.readdirSync(d).filter((n) => AUDIO.test(n) && !n.startsWith(".")).map((n) => path.join(d, n)))
    .filter((f) => !la.musicDirs.some((m) => f.startsWith(m + path.sep)) && shortAudio(f));
  const walk = (d: string, depth: number): string[] => fs.statSync(d).isDirectory()
    ? fs.readdirSync(d).filter((n) => !n.startsWith(".")).flatMap((n) => (depth < 2 ? walk(path.join(d, n), depth + 1) : AUDIO.test(n) ? [path.join(d, n)] : []))
    : AUDIO.test(d) ? [d] : [];
  const libDirs = libsOf(st, "sfx").map((e) => e.path);
  const libFiles = libDirs.flatMap((d) => walk(d, 0));
  const subDirs = libDirs.flatMap((d) => (fs.statSync(d).isDirectory() ? [d, ...fs.readdirSync(d).map((n) => path.join(d, n)).filter((x) => fs.statSync(x).isDirectory())] : []));
  // a nearly silent file (a broken export) is never a candidate
  const audible = (f: string) => {
    try {
      const p = loudnessStats(f).truePeak;
      return !Number.isFinite(p) || p >= -40;
    } catch {
      return true;
    }
  };
  const asFiles = (list: string[], origin: SfxFile["origin"]) => list.filter(audible).map((f) => ({ file: f, origin, credit: creditFor(st, f) }));
  return roleFiles([
    { files: asFiles(longFiles, "long-video"), map: mapOf(la.sfxDirs) },
    { files: asFiles(libFiles, "library"), map: mapOf(subDirs) },
  ]);
}

/** The proposed sound effects for a plan: derived without its own sfx, then the structure's events thinned by the rules. */
function sfxFor(st: State, id: string, plan: Plan, files: Partial<Record<SfxRole, SfxFile>>): PlanSfx[] {
  if (!st.settings.sound.sfx) return [];
  const { data } = deriveFor(st, id, { ...plan, sfx: [] });
  return proposeSfx(data, files, {
    payoff: payoffSpans(data.words, readClip(st.sh, id).brief?.payoff_words || []),
    minGapSec: st.settings.sound.sfx_min_gap_s, gainDb: st.settings.sound.sfx_db,
  });
}

function sayMusic(st: State, id: string, m: ReturnType<typeof musicFor>) {
  say(`${id}: music (one track; in this order: the long video's own music, the library by mood, else a generated track after the user's OK on the price)${m.mood ? `; mood: ${m.mood}` : ""}`);
  if (!m.long.length) say("  the long video's own music: none found (start --music-dir names its folder)");
  m.long.slice(0, 8).forEach((c, k) => say(`  long video ${k + 1}. ${c.file}${c.mood ? ` [${c.mood}]` : ""}: ${c.why}; start_s ${c.start_s}${c.credit ? `; credit: ${c.credit}` : "; NO CREDIT FOUND: ask"}`));
  if (!m.library.length) say("  library: no music row in the libraries file, or no tracks in it");
  m.library.slice(0, 10).forEach((c, k) => say(`  library ${m.long.length + k + 1}. ${c.file}${c.mood ? ` [${c.mood}${c.tags ? `; ${c.tags}` : ""}]` : ""}: ${c.why}${c.credit ? `; credit: ${c.credit}` : "; NO CREDIT FOUND: ask"}`));
  if (m.pick) say(`  pick: ${m.pick.file} (${m.pick.source}${m.pick.source === "long-video" && m.pick.under ? ", played under this clip in the long edit" : ""}), start_s ${m.pick.start_s}`);
  else {
    const svc = st.workspace.music_service;
    say(`  none fits${m.mood ? ` the mood "${m.mood}"` : " (no mood given: --mood names one, or pick from the list)"}: generate one best-fit track ${svc ? `with ${svc}` : "(the workspace names no music service: ask the user)"}` +
      ` only after quoting the price and the user's OK; save it in MK/assets/, then set music {file, source: "generated", credit, approved_by, service, prompt}`);
  }
}

function cmdMusic(st: State, flags: Record<string, unknown>) {
  const mood = typeof flags.mood === "string" ? flags.mood : "";
  for (const id of idsOf(st, flags)) {
    const f = planPath(st.mk, id);
    const plan = fs.existsSync(f) ? readPlan(f) : null;
    const m = musicFor(st, id, mood || plan?.music?.mood || "");
    sayMusic(st, id, m);
    if (plan?.music) say(`  the plan has: ${plan.music.file} (${plan.music.source}, start_s ${plan.music.start_s ?? 0})`);
    if (flags.set !== undefined) {
      if (!plan) {
        say(`  ${id}: no plan yet (run plan)`);
        continue;
      }
      const all = [...m.long, ...m.library];
      const n = typeof flags.set === "string" ? Number(flags.set) : 0;
      const c = n ? all[n - 1] : m.pick;
      if (!c) {
        say(`  ${id}: nothing to set${n ? `: no candidate ${n}` : ": nothing fits (see above)"}`);
        continue;
      }
      plan.music = { ...toPlanMusic(c, m.mood), ...(plan.music?.gain_db !== undefined ? { gain_db: plan.music.gain_db } : {}), ...(plan.music?.fade_in_s !== undefined ? { fade_in_s: plan.music.fade_in_s } : {}) };
      writeJson(f, plan);
      say(`  ${id}: plan music -> ${c.file} (${c.source}, start_s ${c.start_s})${c.credit ? "" : ": NO CREDIT: add it before apply"}`);
    }
  }
  say("then: mk apply SH, and the stills sheet's line shows each short's music");
}

function cmdSfx(st: State, flags: Record<string, unknown>) {
  const files = sfxRoleFiles(st);
  say(`sound-effect roles: ${SFX_ROLES.map((r) => `${r} ${files[r] ? `${path.basename(files[r]!.file)} (${files[r]!.origin})` : "none"}`).join(", ")}`);
  for (const r of SFX_ROLES) if (!files[r]) say(`  no file for ${r} (${ROLE_USE[r]}): a role map (sfx-map.md) or a file named for it`);
  for (const id of idsOf(st, flags)) {
    const f = planPath(st.mk, id);
    if (!fs.existsSync(f)) {
      say(`${id}: no plan yet (run plan)`);
      continue;
    }
    const plan = readPlan(f);
    const list = sfxFor(st, id, plan, files);
    say(`${id}: ${list.length} sound effect(s) proposed: ${list.map((x) => `${x.role} on ${x.on}`).join(", ") || "none"}${plan.sfx.length ? `; the plan has ${plan.sfx.length}` : ""}`);
    if (flags.set) {
      plan.sfx = list;
      writeJson(f, plan);
      say(`  ${id}: plan sfx -> ${list.length} (edit or remove any in plan.json)`);
    }
  }
}

function cmdPlan(st: State, flags: Record<string, unknown>) {
  const look = lookOf(st);
  const guessed: Record<string, string[]> = {};
  for (const id of idsOf(st, flags)) {
    const clip = readClip(st.sh, id);
    const cut = readCut(st, id);
    writeText(path.join(st.mk, id, "words.md"), wordsMd(clip, cut.words));
    // the stack is the default; a short whose face the stack cannot frame gets the classic structure, with the reason
    let settings = st.settings;
    let fallback = "";
    if (st.settings.maker.structure === "stack") {
      const sp = stackPlacement({ w: cut.size.w, h: cut.size.h }, { x: clip.face?.x ?? 0.5, y: clip.face?.y ?? 0.4 });
      if (sp.fits) say(`${id}: the stack frames the face (zoom ${sp.zoom}, top pad ${sp.pad} px)`);
      else {
        fallback = `Classic structure: the stack cannot frame this face (y ${clip.face?.y} of the frame, too low: no zoom fits it between the bottom window's top and the caption band).`;
        settings = { ...st.settings, maker: { ...st.settings.maker, structure: "classic" } };
        say(`${id}: classic structure, not the stack: the face sits too low in the footage (y ${clip.face?.y} of the frame) for the bottom window, so the captions would cover it`);
      }
    }
    // the kit's proposal, always kept next to the plan, so a plan edited by hand can be compared or started over
    const proposal = propose(clip, settings, look, endWanted(st));
    if (fallback) proposal.notes = proposal.notes ? `${fallback} ${proposal.notes}` : fallback;
    // one music track in the rule order, and the structure's soft sound effects
    const mu = musicFor(st, id, "");
    if (mu.pick) {
      proposal.music = toPlanMusic(mu.pick, mu.mood);
      // no cue sheet places a track under this clip: the pick is a guess, the same for every short
      if (!mu.pick.under) {
        (guessed[mu.pick.file] = guessed[mu.pick.file] || []).push(id);
        proposal.music.why = `${proposal.music.why || ""} (a guess: no cue sheet says what played under this clip; pick one per short)`.trim();
      }
    }
    try {
      proposal.sfx = sfxFor(st, id, proposal, sfxRoleFiles(st));
    } catch (e) {
      say(`${id}: no sound effects proposed (${e instanceof Error ? e.message : String(e)})`);
    }
    writeJson(path.join(st.mk, id, "plan.proposal.json"), proposal);
    say(`${id}: music ${mu.pick ? `${mu.pick.file} (${mu.pick.source})` : `none fits: mk music SH --ids ${id} lists the candidates; a generated track needs the user's OK on the price`}; ${proposal.sfx.length} sound effect(s)`);
    const f = planPath(st.mk, id);
    if (fs.existsSync(f) && !flags.fresh) {
      const kept = readPlan(f);
      if (kept.hash && clip.hash && kept.hash !== clip.hash) {
        // a stage 1 change since this plan was written: say so plainly, with what no longer fits
        const bad = stalePlan(kept, clip.words, proposal);
        say(`${id}: STALE PLAN: the clip changed in stage 1 since ${f} was written (hash ${kept.hash} -> ${clip.hash}).` +
          ` Either plan --fresh --ids ${id} (a new proposal; carry the hook, music and graphic ideas over by hand), or fix it by hand and set its "hash" to ${clip.hash}:`);
        for (const line of bad.length ? bad : ["every anchor is still said; check the moments' times in words.md"]) say(`  - ${line}`);
        continue;
      }
      say(`${id}: keeps ${f} (--fresh replaces it)`);
      if (!kept.music) say(`  ${id}: the plan has no music: mk music SH --ids ${id} lists the candidates, --set writes the pick`);
      if (!kept.sfx.length && proposal.sfx.length) say(`  ${id}: the plan has no sound effects: mk sfx SH --ids ${id} --set writes the ${proposal.sfx.length} proposed`);
      continue;
    }
    if (fs.existsSync(f) && nextSeries(st.series?.[id], versions(path.join(st.mk, id, "drafts"), id).pop() ?? 0, today()) !== (st.series?.[id] ?? null)) {
      // a rebuild after drafts: the fix rounds go on counting until the user approves the rebuild's stills
      say(`${id}: a rebuild after drafts: show the user its new stills; their OK (stills --approved --by --note) starts a new series with its own ${st.settings.maker.fix_rounds} fix round(s). Until then the rounds already used still count.`);
    }
    writeJson(f, proposal);
    say(`${id}: proposal -> ${f} (a copy stays in plan.proposal.json); words -> ${path.join(st.mk, id, "words.md")}`);
    say(`  ${id}: the proposal's tones are guesses from the words around each label (a "not" or "never" before it flips it), and the hook's accent lights only a short good part: check both against what is said`);
  }
  for (const [file, ids] of Object.entries(guessed)) {
    if (ids.length > 1) say(`note: ${ids.length} shorts (${ids.join(", ")}) got the same track, ${path.basename(file)}, because no cue sheet (music-cues.json with from_s, to_s) says what played under each clip: choose one per short by its mood (mk music SH --ids <id> --mood <mood>, then --set N), or ask the user`);
  }
}

const libFolders = (st: State) => libraryFolders(st.workspace.libraries, st.workspace.root);

function resolveFile(st: State, file: string): string {
  if (path.isAbsolute(file)) return file;
  for (const lib of libFolders(st)) {
    const dir = fs.statSync(lib).isDirectory() ? lib : path.dirname(lib);
    if (fs.existsSync(path.join(dir, file))) return path.join(dir, file);
  }
  if (st.workspace.root && fs.existsSync(path.join(st.workspace.root, file))) return path.join(st.workspace.root, file);
  const pkgAssets = st.style.source ? path.join(st.style.source, "assets", file) : "";
  if (pkgAssets && fs.existsSync(pkgAssets)) return pkgAssets;
  return path.join(st.mk, "assets", file);
}

function publicCopy(st: State, id: string, file: string): string {
  const src = resolveFile(st, file);
  const rel = path.join("lib", id, path.basename(src));
  const dst = path.join(studioOf(st), "public", rel);
  if (fs.existsSync(src)) {
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
  }
  return rel.split(path.sep).join("/");
}

/** A softened copy of a sound effect in the studio (SOUND.sfxSoften: the top end eased, the attack rounded); its public path. */
function sfxCopy(st: State, id: string, file: string): string {
  const src = resolveFile(st, file);
  const rel = path.join("lib", id, "sfx", path.basename(src).replace(/\.[^.]+$/, "") + ".m4a");
  const dst = path.join(studioOf(st), "public", rel);
  if (fs.existsSync(src) && (!fs.existsSync(dst) || fs.statSync(dst).mtimeMs < fs.statSync(src).mtimeMs)) {
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    const r = run("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", src, "-vn", "-af", SOUND.sfxSoften, "-c:a", "aac", "-b:a", "192k", dst]);
    if (r.code !== 0) fs.copyFileSync(src, dst.replace(/\.m4a$/, path.extname(src)));
  }
  return rel.split(path.sep).join("/");
}

/**
 * Copies a named real logo or screenshot into the studio, public/shorts/<id>/named/<file name>, so the graphics can
 * draw it (<Logo name=.../>); its public path. The file is copied as it is: never converted or recoloured.
 */
function namedCopy(st: State, id: string, file: string): string {
  const src = resolveFile(st, file);
  const rel = path.join("shorts", id, "named", path.basename(src));
  const dst = path.join(studioOf(st), "public", rel);
  if (fs.existsSync(src)) {
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(src, dst);
  }
  return rel.split(path.sep).join("/");
}

/** Copies the long video's thumbnail into the studio for a thumbnail ending; its public path, or null. */
function thumbnailCopy(st: State, id: string): string | null {
  const src = thumbOf(st);
  if (!src) return null;
  const rel = path.join("lib", id, `end-thumbnail${path.extname(src).toLowerCase()}`);
  const dst = path.join(studioOf(st), "public", rel);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
  return rel.split(path.sep).join("/");
}

function deriveFor(st: State, id: string, given?: Plan) {
  const clip = readClip(st.sh, id);
  const cut = readCut(st, id);
  const f = planPath(st.mk, id);
  if (!given && !fs.existsSync(f)) throw new Error(`${id}: no plan (run plan)`);
  const plan = given ?? readPlan(f);
  const look = lookOf(st);
  const out = derive({
    clip, plan, cut: cut.list, words: cut.words, look, settings: st.settings,
    video: { src: `shorts/${id}/speaker.mp4`, w: cut.size.w, h: cut.size.h },
    publicPath: (file) => publicCopy(st, id, file),
    sfxPath: (file) => sfxCopy(st, id, file),
    namedPath: (file) => namedCopy(st, id, file),
    fileExists: (file) => fs.existsSync(resolveFile(st, file)),
    thumbnail: plan.end.mode === "thumbnail" ? thumbnailCopy(st, id) : null,
    endWanted: endWanted(st),
    source: cut.source ?? null,
    holds: cut.holds ?? [],
    mediaInfo: (file) => {
      try {
        const p = probe(resolveFile(st, file));
        return { w: p.width, h: p.height, duration: p.duration };
      } catch {
        return null;
      }
    },
    audioLevel: (file, from = 0, dur = 0) => {
      const key = `${resolveFile(st, file)}|${from}|${dur}`;
      if (!LEVELS.has(key)) {
        try {
          LEVELS.set(key, loudnessStats(resolveFile(st, file), from, dur));
        } catch {
          LEVELS.set(key, null);
        }
      }
      return LEVELS.get(key) ?? null;
    },
  });
  return { clip, cut, plan, look, ...out };
}

function cmdApply(st: State, flags: Record<string, unknown>) {
  if (flags.force) throw new Error(`apply has no --force: fix the errors, or let one kind through with --accept ${ACCEPTABLE.join(",")} (every other check still runs)`);
  const accept = list(flags.accept) as ProblemKind[];
  const wrong = accept.filter((k) => !ACCEPTABLE.includes(k));
  if (wrong.length) throw new Error(`--accept takes ${ACCEPTABLE.join(", ")} only (not ${wrong.join(", ")})`);
  let failed = 0;
  for (const id of idsOf(st, flags)) {
    const { data, problems, look, plan } = deriveFor(st, id);
    for (const p of problems) say(`${id} ${p.level}${p.level === "error" && accept.includes(p.kind) ? ` (accepted: ${p.kind})` : ""}: ${p.what}`);
    const errors = problems.filter((p) => p.level === "error" && !accept.includes(p.kind));
    if (errors.length) {
      say(`${id}: ${errors.length} error(s): not applied`);
      failed++;
      continue;
    }
    writeShort(studioOf(st), id, data, plan.moments.map((m) => ({ id: m.id, idea: m.idea })));
    const gm = graphicsMismatch(graphicsKeys(graphicsSrc(st, id)), plan.moments);
    if (gm.missing.length) say(`${id} warn: graphics.tsx has no component for ${gm.missing.join(", ")}: those moments show a placeholder (the builder adds them)`);
    if (gm.stale.length) say(`${id} warn: graphics.tsx has components for ${gm.stale.join(", ")}, which the plan no longer has (renamed or dropped moments: rename or remove them)`);
    const drawnHere = data.moments.some((m) => !m.media && m.layout !== "broll");
    const geo = [...geometryChecks(data, look, 2), ...captionChecks(data, look, st.settings.captions.max_words), phraseResult(graphicsSrc(st, id), data, drawnHere), namedResult(graphicsSrc(st, id), data)];
    for (const r of geo.filter((x) => !x.pass)) say(`${id} check ${r.level}: ${r.name}: ${r.detail}`);
    const card = data.layouts.filter((l) => l.layout !== "speaker").reduce((n, l) => n + l.to - l.from, 0) / data.fps;
    say(`${id}: applied: ${(data.durationInFrames / data.fps).toFixed(1)} s, ${data.moments.length} moment(s), ${card.toFixed(1)} s not full screen, ${data.framing.length} framing step(s), ${data.pages.length} caption pages, end ${data.end.mode}`);
    for (const line of layoutReport(data)) say(`  ${line}`);
    say(`  sound: ${soundLine(st, id, data)}`);
    if (data.layouts.some((l) => l.layout === "stack")) {
      const sp = stackPlacement({ w: data.video.w, h: data.video.h }, data.face);
      say(sp.fits ? `  stack framing: zoom ${sp.zoom}, face top ${sp.pad} px below the window's top${sp.pad < STACK.facePad ? ` (the face sits low in the footage: less than the usual ${STACK.facePad} px)` : ""}`
        : `  stack framing: NO zoom fits this face: the captions would cover it; use the classic structure`);
    }
  }
  // this call's shorts only: another builder's half-written graphics.tsx is not this call's business
  const tc = typecheck(studioOf(st), idsOf(st, flags).filter((id) => fs.existsSync(path.join(studioOf(st), "src", "shorts", id, "data.json"))));
  if (tc) say(`typecheck failed:\n${tc}`);
  if (failed || tc) process.exitCode = 1;
}

function readData(st: State, id: string): ShortData {
  const f = path.join(studioOf(st), "src", "shorts", id, "data.json");
  if (!fs.existsSync(f)) throw new Error(`${id}: not applied yet (run apply)`);
  return readJson<ShortData>(f);
}

const graphicsSrc = (st: State, id: string) => {
  const f = path.join(studioOf(st), "src", "shorts", id, "graphics.tsx");
  return fs.existsSync(f) ? fs.readFileSync(f, "utf8") : "";
};

// ---------------------------------------------------------------- stills

/** `stills --approved`: the user's OK on each short's newest sheet (or --tag's), in state.json and the shorts feedback log. */
function approveCmd(st: State, ids: string[], flags: Record<string, unknown>) {
  const { by, note } = approvalBy(flags.by, flags.note);
  st.stills_ok = st.stills_ok || {};
  for (const id of ids) {
    const ok = approveStills(path.join(st.mk, id, "stills"), by, today(), typeof flags.tag === "string" ? flags.tag : undefined, note);
    st.stills_ok[id] = ok;
    say(`${id}: stills approved: ${ok.sheet} (${by}, ${ok.date})${note ? `: ${note}` : ""}`);
    // new stills approved after drafts (a rebuild the user signed off on): a new series, so its first draft gets its
    // own fix rounds instead of being refused as a late round. Only the user's OK starts one, never plan --fresh.
    const cur = st.series?.[id];
    const last = versions(path.join(st.mk, id, "drafts"), id).pop() ?? 0;
    // only new stills (a sheet made after the newest draft) start a series: approving the same sheet again does not
    // (a sheet carried from an earlier one, for a round of other shorts, counts by the time of its source)
    const draftFile = path.join(st.mk, id, "drafts", `${id}-v${last}.mp4`);
    const newer = sheetMadeMs(path.join(st.mk, id, "stills"), ok.sheet) > (fs.existsSync(draftFile) ? fs.statSync(draftFile).mtimeMs : 0);
    const ns = nextSeries(cur, last, today(), newer);
    if (ns && ns !== cur) {
      (st.series = st.series || {})[id] = ns;
      say(`${id}: new series r${ns.n} after the approved stills: its first draft is v${ns.base + 1}, with its own ${st.settings.maker.fix_rounds} fix round(s)`);
    } else if (last > (cur?.base ?? 0) && !newer) {
      say(`${id}: ${ok.sheet} is older than draft v${last}: the OK is recorded, and the fix rounds already used still count (only new stills start a new series)`);
    }
    const log = st.workspace.feedback_log;
    if (log) {
      fs.mkdirSync(path.dirname(log), { recursive: true });
      fs.appendFileSync(log, `- ${today()} ${path.basename(path.dirname(st.sh))} ${id} stills ${ok.sheet}: approved by ${by}${note ? `: ${note}` : ""}\n`);
    }
  }
  saveState(st);
}

function cmdStills(st: State, flags: Record<string, unknown>) {
  const ids = idsOf(st, flags);
  if (flags.approved) return approveCmd(st, ids, flags);
  // no --tag: the next version over every short in this call (v1, then v2 on a re-run, ...), so one round shares one name
  const existing = st.ids.flatMap((id) => { const d = path.join(st.mk, id, "stills"); return fs.existsSync(d) ? fs.readdirSync(d) : []; });
  const tag = typeof flags.tag === "string" ? flags.tag : nextStillsTag(existing);
  say(typeof flags.tag === "string" ? `stills tag ${tag}` : `stills version ${tag}${tag === "v1" ? "" : " (earlier versions kept)"}`);
  const jobs: StillJob[] = [];
  const plan: Record<string, { file: string; label: string }[]> = {};
  for (const id of ids) {
    const d = readData(st, id);
    const dir = path.join(st.mk, id, "stills", tag);
    plan[id] = keyFrames(d).map((k) => {
      const file = path.join(dir, `f${String(k.frame).padStart(5, "0")}.jpg`);
      jobs.push({ comp: `short-${id}`, frame: k.frame, out: file, props: { id, mode: "full" }, scale: 0.5 });
      return { file, label: `${(k.frame / d.fps).toFixed(1)} s ${k.label}` };
    });
  }
  renderStills(studioOf(st), jobs, path.join(st.mk, ids.length === 1 ? ids[0] : ".", `stills-job-${tag}.json`));
  // one version per round across every short: the shorts left out of this call carry their newest sheet to it
  if (typeof flags.tag !== "string") {
    for (const c of carrySheets(st.mk, st.ids.filter((x) => !ids.includes(x)), tag)) say(`${c.id}: unchanged, ${c.from} carried to sheet-${tag}.jpg`);
  }
  for (const id of ids) {
    const sheet = path.join(st.mk, id, "stills", `sheet-${tag}.jpg`);
    forgetCarried(path.dirname(sheet), `sheet-${tag}.jpg`);
    if (typeof flags.tag === "string" && fs.existsSync(sheet)) say(`${id}: replaces the earlier sheet-${tag}.jpg (leave out --tag to get the next version)`);
    contactSheet(plan[id], sheet, plan[id].length > 16 ? 5 : 4, 360, 640);
    say(`${id}: stills sheet (${plan[id].length} frames, the hook to the last frame) -> ${sheet}`);
    say(`${id}: ${soundLine(st, id, readData(st, id))}`);
    // the fill and panel checks, so builders and the stills stop see them before any draft
    for (const r of graphicChecks(st, id, readData(st, id), lookOf(st))) say(`${id} ${r.pass ? "ok" : r.level}: ${r.name}: ${r.detail}`);
  }
  if (st.stills_stop) say(`show the user the sheets; when they say OK, record it in their words: mk stills SH${ids.length < st.ids.length ? ` --ids ${ids.join(",")}` : ""} --approved --by "<the user's name>" --note "<their words>"`);
}

// ---------------------------------------------------------------- draft, check, final

function versions(dir: string, id: string): number[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).map((n) => new RegExp(`^${id}-v(\\d+)\\.mp4$`).exec(n)).filter(Boolean).map((m) => Number(m![1])).sort((a, b) => a - b);
}

/**
 * The balance check and the panel-never-empty check: each drawn graphic rendered alone on the plain stage. The
 * balance check measures each moment built (just before the next opens or its stretch ends): its content's
 * share of the panel, its centre, and ink cut off at the box's edge (clipped text).
 */
function graphicChecks(st: State, id: string, d: ShortData, look: Look): Result[] {
  const drawn = d.moments.filter((m) => !m.media && m.layout !== "broll");
  if (!drawn.length) return [balanceResult([]), openResult([], d.fps), textSizeResult("", false), bigTextResult("", false, false), usageResult([], false), objectResult([]), countResult("", false), phraseResult("", d, false), textPadResult("", false), faintResult("", false)];
  const dir = path.join(st.mk, id, "fill");
  const builtAt = (m: ShortData["moments"][number]) => {
    const seg = d.layouts.find((l) => l.layout === m.layout && m.from >= l.from && m.from < l.to);
    const list = seg ? stretchMoments(d.moments, seg) : [m];
    const k = list.findIndex((x) => x.id === m.id);
    const end = k >= 0 && k + 1 < list.length ? (list[k + 1].open ?? list[k + 1].from) : Math.max(m.to, seg?.to ?? m.to);
    return Math.max(m.from, end - Math.round(0.5 * d.fps));
  };
  const built: StillJob[] = drawn.map((m) => ({
    comp: `short-${id}`, frame: builtAt(m), out: path.join(dir, `${m.id}.png`), props: { id, mode: "fill-check" }, scale: 0.5,
  }));
  const opens = openFrames(d);
  const openJobs: StillJob[] = opens.map((o) => ({
    comp: `short-${id}`, frame: o.frame, out: path.join(dir, `${o.id}-open-${String(o.frame).padStart(5, "0")}.png`),
    props: { id, mode: "fill-check" }, scale: 0.5,
  }));
  renderStills(studioOf(st), [...built, ...openJobs], path.join(st.mk, id, "fill-job.json"));
  const bg = hexToRgb(look.stage);
  const panelOf = (m: { layout: string }) => (m.layout === "card" ? LAYOUT.panel : m.layout === "stack" ? STACK.panel : LAYOUT.graphic);
  const region = (m: { layout: string }) => {
    const s = panelOf(m);
    const pad = m.layout === "stack" ? STACK.slotPad : LAYOUT.slotPad;
    return { x: s.x + pad, y: s.y + pad, w: s.w - 2 * pad, h: s.h - 2 * pad };
  };
  const share = (m: { layout: string }) => { const r = region(m), p = panelOf(m); return (r.w * r.h) / (p.w * p.h); };
  const measure = (file: string, r: ReturnType<typeof region>, scale: number) => {
    const occ = occupancy(file, r, bg, scale);
    return { ...contentBox(file, r, bg, scale), cells: occ.share };
  };
  const balance = drawn.map((m, k) => {
    const r = region(m);
    const got = measure(built[k].out, r, 0.5);
    // area as a share of the panel (the box is the panel less its margin)
    return { id: m.id, ...got, area: got.area * share(m), clipped: edgesTouched(built[k].out, r, bg, 0.5) };
  });
  const open = opens.map((o, k) => {
    const r = region(drawn.find((m) => m.id === o.id)!);
    return { id: o.id, frame: o.frame, ...measure(openJobs[k].out, r, 0.5), solid: solidShare(openJobs[k].out, r, bg, 0.5, LIMITS.solidPx) };
  });
  // stage usage: the strong ink only, measured over the whole panel
  const usage = drawn.map((m, k) => {
    const pnl = panelOf(m);
    const b = contentBox(built[k].out, { x: pnl.x, y: pnl.y, w: pnl.w, h: pnl.h }, bg, 0.5, LIMITS.strongInk);
    return { id: m.id, w: b.right - b.left, h: b.bottom - b.top, empty: b.empty };
  });
  // object size: the solid connected shapes of strong ink in the graphic box, each built graphic
  // in a stack one object is judged against the whole stage, not the box inside its margin
  const objects = drawn.map((m, k) => ({ id: m.id, blobs: blobs(built[k].out, m.layout === "stack" ? STACK.panel : region(m), bg, 0.5, LIMITS.strongInk) }));
  const stack = d.layouts.some((l) => l.layout === "stack");
  const src = graphicsSrc(st, id);
  return [balanceResult(balance), openResult(open, d.fps), textSizeResult(src, true), bigTextResult(src, true, stack), usageResult(usage, stack), objectResult(objects), countResult(src, true), phraseResult(src, d, true), textPadResult(src, true), faintResult(src, true)];
}

/** One line for the stills stop: the music pick and the sound effects. */
function soundLine(st: State, id: string, d: ShortData): string {
  const f = planPath(st.mk, id);
  const pm = fs.existsSync(f) ? readPlan(f).music : null;
  const m = d.music;
  const roles = d.sfx.map((x) => x.role || "sound").join(", ");
  return `${m ? `music ${path.basename(m.file)} (${m.source === "long-video" ? "the long video's own music" : m.source === "library" ? "from the library" : "generated"}${m.mood ? `, ${m.mood}` : ""}, from ${(m.trim / d.fps).toFixed(1)} s, ${pm?.gain_db ?? st.settings.sound.music_db} dB under the speech)` : "NO MUSIC (mk music SH)"}; ` +
    `${d.sfx.length} sound effect(s)${roles ? ` (${roles})` : ""}`;
}

/**
 * The sound checks: one music track, credited; the sound effects' count, spacing, hook and payoff rules; and the
 * speech on top: the speech's level in the cut against the music stem (the music file through the same curve the
 * render plays) during the words. The loudness checks measure the rendered mix.
 */
function soundChecks(st: State, id: string, d: ShortData): Result[] {
  const out: Result[] = [];
  const clip = readClip(st.sh, id);
  const m = d.music;
  out.push(m ? { name: "music: one track", pass: true, level: "error", detail: `${path.basename(m.file)} (${m.source})` }
    : { name: "music: one track", pass: false, level: "warn", detail: "no music: every short gets one track (mk music SH)" });
  const uncredited = [...(m && !m.credit ? [m.file] : []), ...d.sfx.filter((x) => !x.credit).map((x) => x.src)];
  out.push({ name: "sound credited", pass: !uncredited.length, level: "error", detail: uncredited.length ? `no credit: ${uncredited.join(", ")}` : "ok" });
  const probs = sfxProblemsOf(d, clip, st.settings.sound.sfx_min_gap_s);
  const errs = probs.filter((p) => p.level === "error");
  out.push({ name: "sound effects", pass: !probs.length, level: errs.length ? "error" : "warn",
    detail: probs.length ? probs.map((p) => p.what).join("; ") : `${d.sfx.length} (at most about one per ${st.settings.sound.sfx_min_gap_s} s, none on the hook's first words or the payoff)` });
  if (m) {
    try {
      const step = 0.05;
      const speech = soundLevels(cutPaths(st, id).video, 0, d.durationInFrames / d.fps, step, EAR_WEIGHT);
      const musicFile = path.join(studioOf(st), "public", m.src);
      const fileDur = probe(musicFile).duration;
      const fileDb = soundLevels(musicFile, 0, fileDur, step, EAR_WEIGHT);
      const r = speech && fileDb ? speechMargin(speech, musicStemDb(fileDb, step, d), d.words, d.fps, step) : null;
      if (!r) out.push({ name: "speech on top", pass: false, level: "warn", detail: "could not measure the speech or the music" });
      else {
        const [lo, hi] = SOUND.marginDb;
        const pass = r.margin >= lo && r.margin <= hi;
        out.push({ name: "speech on top", pass, level: r.margin < SOUND.marginErrorDb ? "error" : "warn",
          detail: `the music sits ${r.margin} dB under the speech during the words (aim ${lo} to ${hi}; music.gain_db or sound.music_db moves it)` });
      }
    } catch (e) {
      out.push({ name: "speech on top", pass: false, level: "warn", detail: `not measured: ${e instanceof Error ? e.message : String(e)}` });
    }
  }
  return out;
}

const sfxProblemsOf = (d: ShortData, clip: Clip, minGapSec: number) => sfxProblems({
  at: d.sfx.map((x) => ({ frame: x.at, what: `${path.basename(x.src)}${x.role ? ` (${x.role})` : ""}`, gain_db: SOUND.sfxDb })),
  fps: d.fps, hookClear: hookClearFrame(d.words), payoff: payoffSpans(d.words, clip.brief?.payoff_words || []), minGapSec,
});

function runChecks(st: State, id: string, file: string, final: boolean): { results: Result[]; out: string } {
  const d = readData(st, id);
  const look = lookOf(st);
  const clip = readClip(st.sh, id);
  const cut = readCut(st, id);
  const src = graphicsSrc(st, id);
  const size = final ? { w: CANVAS.w, h: CANVAS.h } : { w: Math.round(CANVAS.w * DRAFT_SCALE), h: Math.round(CANVAS.h * DRAFT_SCALE) };
  const results: Result[] = [
    ...fileChecks(file, d, { lufs: st.settings.audio.lufs, tp: st.settings.audio.true_peak }, size, cut.list.end ?? null),
    syncCheck(cut.list, clip, cut.kind === "footage"),
    ...geometryChecks(d, look, 1),
    ...captionChecks(d, look, st.settings.captions.max_words),
    speakerBlackResult(blackRuns(frameLumas(cutPaths(st, id).video)), cut.holds ?? [], d.fps),
    ...numberChecks(d, clip, src),
    placeholderCheck(d, src, final),
    namedResult(src, d),
    ...soundChecks(st, id, d),
    ...graphicChecks(st, id, d, look),
  ];
  if (cut.hash !== clip.hash) results.push({ name: "clip unchanged", pass: false, level: "error", detail: "the clip changed in the finder after the cut: cut, plan and apply again" });
  const out = file.replace(/\.mp4$/, "-checks.json");
  writeJson(out, { file, date: today(), ...summary(results), results });
  return { results, out };
}

/** Lines said once per run (a limit of the source, not of a plan): "ending settles" per short, gathered. */
const RUN_NOTES: string[] = [];

function sayRunNotes() {
  if (!RUN_NOTES.length) return;
  say(`note (once for this run): ${RUN_NOTES.length} short(s) end less than ${END.settleSec} s after the last word because the source has no more room (${RUN_NOTES.join(", ")}): nothing to fix in the plan`);
  RUN_NOTES.length = 0;
}

function printChecks(id: string, results: Result[], out: string) {
  for (const r of results) if (r.note && r.name === "ending settles") RUN_NOTES.push(`${id} ${r.note}`);
  const s = summary(results);
  say(`${id}: checks ${s.pass ? "pass" : "FAIL"} (${s.errors} error(s), ${s.warnings} warning(s)) -> ${out}`);
  for (const r of results.filter((x) => !x.pass)) say(`  ${r.level}: ${r.name}: ${r.detail}`);
}

const runLog = (st: State) => path.join(st.mk, "draft-run.log");

/**
 * `draft --background`: the same command in a detached process, so no single call waits for the renders (a
 * draft takes minutes per short). Its output goes to MK/draft-run.log, which ends with "draft run finished".
 */
function draftInBackground(st: State, ids: string[], flags: Record<string, unknown>, force: { by: string; note: string } | null) {
  // one background run at a time: a second would race the first for version numbers and rename its live log.
  // The lock is claimed in one step before the log is touched or a child starts (draftlock.ts).
  const log = runLog(st);
  const claim = claimDraftRun(st.mk, fs.existsSync(log) ? fs.readFileSync(log, "utf8") : "");
  if (claim.held) throw new Error(`drafts rendering in the background (pid ${claim.owner.pid}, log ${log}): wait for "draft run finished" in its log, then run this again`);
  const token = claim.owner.token;
  let child: ReturnType<typeof spawn>;
  try {
    const kept = rotateLog(log);
    if (kept) say(`the earlier run's log -> ${kept}`);
    fs.writeFileSync(log, `draft run started ${new Date().toISOString()} for ${ids.join(", ")}\n`);
    // node itself runs tsx's own entry, on every platform (node_modules/.bin/tsx is a shell script, which Windows
    // cannot spawn); without the install, npx elsewhere, and on Windows a refusal (npx is a .cmd there)
    const tsx = path.join(SKILL, "node_modules", "tsx", "dist", "cli.mjs");
    const args = [path.join(SKILL, "kit", "cli.ts"), "draft", st.sh, "--ids", ids.join(","), ...(st.test ? ["--test"] : []), ...(force ? ["--force", "--by", force.by, "--note", force.note] : []),
      ...(typeof flags["user-fix"] === "string" ? ["--user-fix", flags["user-fix"], ...(force ? [] : ["--by", String(flags.by)])] : [])];
    const fd = fs.openSync(log, "a");
    const local = fs.existsSync(tsx);
    // npx on Windows needs the shell, which splits and reinterprets the user's words: refuse instead
    if (!local && process.platform === "win32") throw new Error(`the skill's packages are not installed (${tsx} is missing): install them in ${SKILL} (pnpm install), then run this again`);
    child = spawn(local ? process.execPath : "npx", local ? [tsx, ...args] : ["tsx", ...args], {
      detached: true, windowsHide: true, stdio: ["ignore", fd, fd], env: { ...process.env, MK_DRAFT_RUN: "1", MK_DRAFT_TOKEN: token },
    });
    if (!child.pid) throw new Error("the background draft did not start");
    child.unref();
    // the child holds the lock from here (it may already have finished and released it: then nothing changes)
    handDraftRun(st.mk, token, child.pid);
  } catch (e) {
    releaseDraftRun(st.mk, token);
    throw e;
  }
  say(`drafts rendering in the background for ${ids.join(", ")} (pid ${child.pid}); log -> ${log}`);
  if (typeof flags["user-fix"] === "string") say(`each new draft is recorded as a user-approved fix ("${flags["user-fix"]}"): final accepts it once its checks pass`);
  say(`wait: check the log every minute or two with short calls (it ends with "draft run finished"), or \`mk status SH\`; never one call longer than 10 min`);
}

/** A line in the shorts feedback log (when the workspace has one). */
function logUserWords(st: State, id: string, text: string) {
  const log = st.workspace.feedback_log;
  if (!log) return;
  fs.mkdirSync(path.dirname(log), { recursive: true });
  fs.appendFileSync(log, `- ${today()} ${path.basename(path.dirname(st.sh))} ${id}: ${text}\n`);
}

/** The user's words for a --force (checked before any work), or null without --force. */
function forceWords(flags: Record<string, unknown>, what: string) {
  return flags.force ? userWords(flags.by, flags.note, what) : null;
}

/** Record a --force the user allowed: in state.json and the shorts feedback log. */
function recordForce(st: State, id: string, cmd: string, why: string, w: { by: string; note: string }) {
  (st.forced = st.forced || []).push({ id, cmd, why, ...w, date: today() });
  saveState(st);
  logUserWords(st, id, `${cmd} --force (${why}), allowed by ${w.by}: ${w.note}`);
}

/**
 * A fix the user asked for after the fix rounds: written to the shorts feedback log (when the workspace has one)
 * and to state.json, so `final` accepts the draft it makes once its checks pass. It is not a fix round.
 */
function recordUserFix(st: State, id: string, note: string, version: number, by: string) {
  st.user_fixes = st.user_fixes || {};
  (st.user_fixes[id] = st.user_fixes[id] || []).push({ note, by, date: today(), version });
  saveState(st);
  const log = st.workspace.feedback_log;
  if (log) {
    fs.mkdirSync(path.dirname(log), { recursive: true });
    fs.appendFileSync(log, `- ${today()} ${path.basename(path.dirname(st.sh))} ${id} v${version}: user-approved fix after the fix rounds, asked by ${by}: ${note}\n`);
  }
}

/** The user fix that made a short's draft version `version`, or null. */
function userFixFor(st: State, id: string, version: number) {
  return (st.user_fixes?.[id] || []).find((x) => x.version === version) ?? null;
}

function cmdDraft(st: State, flags: Record<string, unknown>) {
  const userFix = typeof flags["user-fix"] === "string" ? String(flags["user-fix"]).trim() : "";
  if (flags["user-fix"] !== undefined && !userFix) throw new Error(`--user-fix takes the user's note: --user-fix "<what the user asked for>" --by "<the user's name>"`);
  const fixBy = typeof flags.by === "string" ? flags.by.trim() : "";
  if (userFix && !fixBy) throw new Error(`--user-fix records a fix the user asked for: add --by "<the user's name>" (the --user-fix text is their words). Never decide it yourself.`);
  const force = forceWords(flags, "draft --force (a draft past the fix rounds)");
  const child = isDraftChild(st.mk);
  // the stills stop: a series' first draft needs the user's OK on its newest stills sheet; later drafts only warn
  // (start --no-stills skips the stop on purpose)
  if (st.stills_stop && !child) {
    const refused: string[] = [];
    for (const id of idsOf(st, flags)) {
      const dir = path.join(st.mk, id, "stills"), ok = st.stills_ok?.[id];
      const gate = stillsGateProblem(dir, ok, versions(path.join(st.mk, id, "drafts"), id).pop() ?? 0, st.series?.[id]?.base ?? 0);
      if (gate) refused.push(`${id}: ${gate}`);
      else {
        const pr = approvalProblem(dir, ok);
        if (pr) say(`${id} warn: stills: ${pr}`);
      }
    }
    if (refused.length) throw new Error(`stills stop: the first draft waits for the user's OK on the stills\n  ${refused.join("\n  ")}`);
  }
  if (flags.background) return draftInBackground(st, idsOf(st, flags), flags, force);
  const tc = typecheck(studioOf(st), idsOf(st, flags));
  if (tc) throw new Error(`typecheck failed:\n${tc}`);
  for (const id of idsOf(st, flags)) {
    const dir = path.join(st.mk, id, "drafts");
    const series = st.series?.[id];
    const base = series?.base ?? 0;
    // the version is picked under the render lock and its file written before the lock is let go, so two runs
    // can never write the same <id>-vN.mp4
    const v = withRenderLock(() => {
      const v = (versions(dir, id).pop() ?? 0) + 1;
      const maxV = draftLimit(base, st.settings.maker.fix_rounds, (st.user_fixes?.[id] || []).map((x) => x.version));
      if (v > maxV && force && !userFix) recordForce(st, id, "draft", `v${v} past the ${st.settings.maker.fix_rounds} fix round(s)`, force);
      else if (v > maxV && !userFix) {
        say(`${id}: v${v - 1} was the last fix round${series ? ` of rebuild series r${series.n}` : ""} (at most ${st.settings.maker.fix_rounds}). Stop and ask the user with every open note; ` +
          `when the user asks for a fix, make it and run draft --ids ${id} --user-fix "<their note>".`);
        process.exitCode = 1;
        return 0;
      }
      // a fix the user asked for is recorded whatever the round: final then accepts this draft once its checks pass
      if (userFix) {
        recordUserFix(st, id, userFix, v, fixBy);
        say(`${id}: v${v} is a user-approved fix ("${userFix}"), not a fix round: final accepts it once its checks pass, without a fresh review`);
      }
      const raw = path.join(dir, `${id}-v${v}.raw.mp4`);
      renderVideo(studioOf(st), id, raw, "draft");
      normalizeLoudness(raw, path.join(dir, `${id}-v${v}.mp4`), st.settings.audio.lufs, st.settings.audio.true_peak);
      fs.rmSync(raw, { force: true });
      return v;
    });
    if (!v) continue;
    const out = path.join(dir, `${id}-v${v}.mp4`);
    const sheet = path.join(dir, `${id}-v${v}-sheet.jpg`);
    videoSheet(out, sheet, 16, 4);
    const { results, out: co } = runChecks(st, id, out, false);
    // a user-approved fix past the fix rounds is not a fix round
    if (!userFixFor(st, id, v)) st.rounds[id] = roundsUsed(v, base);
    saveState(st);
    const stillsSheet = newestSheet(path.join(st.mk, id, "stills"));
    const ok = st.stills_ok?.[id];
    // only this series' reviews: after a rebuild the earlier notes are about moments that no longer exist
    const earlier = reviewsSince(fs.readdirSync(path.join(st.mk, id)), base);
    const uf = userFixFor(st, id, v);
    writeText(path.join(st.mk, id, "review-input.md"), [
      `# ${id} v${v}: files for the fresh reviewer`, "",
      ...(series ? [`- a rebuild (series r${series.n}, plan made again on ${series.date}): v${v} is draft ${v - base} of this build; the drafts and reviews before v${base + 1} were of an earlier build and are not listed`] : []),
      ...(uf ? [`- user-approved fix after the fix rounds: "${uf.note}". Look at the fixed moment, and that nothing else broke.`] : []),
      ...(earlier.length ? [`- earlier reviews (check each note is fixed): ${earlier.map((n) => path.join(st.mk, id, n)).join(", ")}`] : []),
      `- draft: ${out}`, `- contact sheet (16 frames): ${sheet}`, `- sound (you cannot hear it; the checks measure it): ${soundLine(st, id, readData(st, id))}`,
      `- stills sheet (the newest; ignore every other file in that folder): ${stillsSheet ?? "none yet (run stills)"}`,
      `- stills the user approved: ${ok ? `${path.join(st.mk, id, "stills", ok.sheet)} (${ok.by}, ${ok.date})` : "not recorded"}`, `- checks: ${co}`,
      `- plan: ${planPath(st.mk, id)}`, `- words: ${path.join(st.mk, id, "words.md")}`,
      `- clip card: ${path.join(clipFolder(st.sh, id) || "", "card.md")}`, `- write: ${path.join(st.mk, id, `review-v${v}.json`)}`, "",
    ].join("\n"));
    say(`${id}: draft v${v} -> ${out}`);
    printChecks(id, results, co);
  }
  sayRunNotes();
  if (process.env.MK_DRAFT_RUN) {
    // always written, so a poll of the log ends even if the lock was lost; the release needs the token
    say(`draft run finished ${new Date().toISOString()}`);
    releaseDraftRun(st.mk, process.env.MK_DRAFT_TOKEN); // only this run's own lock
  }
}

function newest(st: State, id: string): { file: string; final: boolean } | null {
  const fin = finalPath(st, id);
  if (fs.existsSync(fin)) return { file: fin, final: true };
  const dir = path.join(st.mk, id, "drafts");
  const v = versions(dir, id).pop();
  return v ? { file: path.join(dir, `${id}-v${v}.mp4`), final: false } : null;
}

function cmdCheck(st: State, flags: Record<string, unknown>) {
  for (const id of idsOf(st, flags)) {
    const n = typeof flags.file === "string" ? { file: flags.file, final: flags.file.includes(`${path.sep}final${path.sep}`) } : newest(st, id);
    if (!n) {
      say(`${id}: nothing rendered yet`);
      continue;
    }
    const { results, out } = runChecks(st, id, n.file, n.final);
    printChecks(id, results, out);
  }
  sayRunNotes();
}

const finalName = (st: State, id: string) => `${id}-${slug(readClip(st.sh, id).hook_title || id)}`;
const finalPath = (st: State, id: string) => path.join(st.mk, "final", `${finalName(st, id)}.mp4`);

function latestReview(st: State, id: string): { verdict: string; score: number | string; notes: string; file: string } | null {
  const dir = path.join(st.mk, id);
  if (!fs.existsSync(dir)) return null;
  const files = fs.readdirSync(dir).filter((n) => /^review-v\d+\.json$/.test(n)).sort((a, b) => Number(/\d+/.exec(a)![0]) - Number(/\d+/.exec(b)![0]));
  if (!files.length) return null;
  const r = readJson<any>(path.join(dir, files[files.length - 1]));
  return { verdict: String(r.verdict ?? ""), score: r.score ?? "", notes: String(r.summary ?? r.notes ?? ""), file: files[files.length - 1] };
}

function cmdFinal(st: State, flags: Record<string, unknown>) {
  const force = forceWords(flags, "final --force (a final without a passing review)");
  const tc = typecheck(studioOf(st), idsOf(st, flags));
  if (tc) throw new Error(`typecheck failed:\n${tc}`);
  for (const id of idsOf(st, flags)) {
    const rev = latestReview(st, id);
    const dv = versions(path.join(st.mk, id, "drafts"), id).pop() ?? 0;
    const uf = dv ? userFixFor(st, id, dv) : null;
    const checks = dv ? readJson<any>(path.join(st.mk, id, "drafts", `${id}-v${dv}-checks.json`), null as any) : null;
    const gate = finalGate({ draft: dv, review: rev ? { verdict: rev.verdict, version: Number(/\d+/.exec(rev.file)![0]) } : null, userFix: uf ? uf.note : null, checks });
    if (!gate.ok && !force) {
      say(`${id}: final not rendered: ${gate.why} (only the user can allow it anyway: --force --by "<their name>" --note "<their words>")`);
      process.exitCode = 1;
      continue;
    }
    say(`${id}: ${gate.ok ? gate.why : `--force: ${gate.why}`}: rendering the final`);
    const out = finalPath(st, id);
    const raw = out.replace(/\.mp4$/, ".raw.mp4");
    const d0 = readData(st, id);
    if (!d0.source) say(`${id}: note: the final renders from the cut, one more encode than from source: ${readCut(st, id).source_why || "cut.json names no source stretch (run cut again to take one)"}`);
    renderVideo(studioOf(st), id, raw, "final", { source: Boolean(d0.source) });
    normalizeLoudness(raw, out, st.settings.audio.lufs, st.settings.audio.true_peak);
    fs.rmSync(raw, { force: true });
    const d = readData(st, id);
    const srtFile = out.replace(/\.mp4$/, ".srt");
    writeText(srtFile, srt(d.pages, d.fps));
    writePostScaffold(st, id);
    const { results, out: co } = runChecks(st, id, out, true);
    // recorded once the final exists
    if (!gate.ok && force) recordForce(st, id, "final", gate.why, force);
    say(`${id}: final -> ${out}; captions -> ${srtFile}`);
    printChecks(id, results, co);
  }
  sayRunNotes();
}

// ---------------------------------------------------------------- post, credits, page, handover

const postPath = (st: State, id: string) => path.join(st.mk, "final", `${finalName(st, id)}-post.md`);

function writePostScaffold(st: State, id: string): string {
  const f = postPath(st, id);
  if (!fs.existsSync(f)) writeText(f, postScaffold(readClip(st.sh, id), st.settings.platforms, st.settings.hashtags));
  return f;
}

function cmdPost(st: State, flags: Record<string, unknown>) {
  let bad = 0;
  for (const id of idsOf(st, flags)) {
    const f = writePostScaffold(st, id);
    if (!flags.lint) {
      say(`${id}: post texts -> ${f}`);
      continue;
    }
    const probs = lintPost(fs.readFileSync(f, "utf8"), readClip(st.sh, id), st.settings.platforms);
    if (probs.length) bad++;
    say(`${id}: post ${probs.length ? "FAIL" : "ok"}${probs.length ? ": " + probs.join("; ") : ""}`);
  }
  if (bad) process.exitCode = 1;
}

function cmdCredits(st: State): string {
  const lines = new Map<string, CreditLine>();
  const add = (what: string, credit: string, id: string) => {
    const l = lines.get(what) || { what, credit, used_in: [] };
    if (!l.used_in.includes(id)) l.used_in.push(id);
    lines.set(what, l);
  };
  for (const id of st.ids) {
    const f = planPath(st.mk, id);
    if (!fs.existsSync(f)) continue;
    const p: Plan = readPlan(f);
    for (const m of p.moments) {
      if (m.media) add(`b-roll ${m.media.file}`, m.media.credit, id);
      for (const n of m.named || []) add(`${n.name} (${n.file})`, n.source, id);
    }
    if (p.music) {
      const from = p.music.source === "long-video" ? "the long video's own music" : p.music.source === "library" ? "the workspace's music library"
        : `generated${p.music.service ? ` with ${p.music.service}` : ""}${p.music.approved_by ? `, price approved by ${p.music.approved_by}` : ""}`;
      add(`music ${p.music.file} (${from})`, p.music.credit, id);
    }
    for (const x of p.sfx) add(`sound effect ${x.file}${x.role ? ` (${x.role})` : ""}`, x.credit, id);
  }
  const out = path.join(st.mk, "final", "credits.md");
  writeText(out, creditsMd([...lines.values()], fontNames(st.style.source), st.style.neutral ? "none (plain neutral look)" : st.style.name));
  say(`credits -> ${out}`);
  return out;
}

function cmdPage(st: State, status?: string): string {
  const shorts: PageShort[] = st.ids.map((id) => {
    const n = newest(st, id);
    const checksFile = n ? n.file.replace(/\.mp4$/, "-checks.json") : "";
    const ch = checksFile && fs.existsSync(checksFile) ? readJson<any>(checksFile) : null;
    const stillsDir = path.join(st.mk, id, "stills");
    const sheets = fs.existsSync(stillsDir) ? fs.readdirSync(stillsDir).filter((x) => x.startsWith("sheet-")).map((x) => path.join(stillsDir, x)).sort((a, b) => fs.statSync(a).mtimeMs - fs.statSync(b).mtimeMs) : [];
    const rev = latestReview(st, id);
    const srtFile = n?.final ? n.file.replace(/\.mp4$/, ".srt") : null;
    const post = fs.existsSync(postPath(st, id)) ? postPath(st, id) : null;
    const joins = path.join(st.mk, id, "joins.m4a");
    return {
      id, hook: readClip(st.sh, id).hook_title, video: n?.file ?? null, videoKind: n ? (n.final ? "final" : "draft") : "none",
      sheet: sheets.pop() ?? null,
      checks: ch ? { pass: ch.pass, errors: ch.errors, warnings: ch.warnings, lines: ch.results.map((r: Result) => `${r.pass ? "ok" : r.level}: ${r.name}: ${r.detail}`) } : null,
      review: rev, post, srt: srtFile && fs.existsSync(srtFile) ? srtFile : null, joins: fs.existsSync(joins) ? joins : null,
    };
  });
  const credits = path.join(st.mk, "final", "credits.md");
  const finals = shorts.filter((s) => s.videoKind === "final").length;
  const st2 = status ?? (finals === shorts.length ? "Ready to post." : `${finals} of ${shorts.length} finished; the rest are drafts.`);
  const out = buildPage(st.sh, `Shorts${st.test ? " (test run)" : ""}`, shorts, fs.existsSync(credits) ? credits : null, st2);
  say(`page -> ${out}`);
  return out;
}

function cmdHandover(st: State) {
  const problems: string[] = [];
  for (const id of st.ids) {
    const fin = finalPath(st, id);
    if (!fs.existsSync(fin)) {
      problems.push(`${id}: no final`);
      continue;
    }
    const ch = readJson<any>(fin.replace(/\.mp4$/, "-checks.json"), null as any);
    if (!ch || !ch.pass) problems.push(`${id}: final checks do not pass`);
    if (!fs.existsSync(fin.replace(/\.mp4$/, ".srt"))) problems.push(`${id}: no captions file`);
    const pf = postPath(st, id);
    const probs = fs.existsSync(pf) ? lintPost(fs.readFileSync(pf, "utf8"), readClip(st.sh, id), st.settings.platforms) : ["no post texts"];
    for (const p of probs) problems.push(`${id} post: ${p}`);
  }
  cmdCredits(st);
  const ready = !problems.length;
  cmdPage(st, ready ? "Ready to post. Check one private upload per platform the first time: the safe box clears the buttons, but each app changes." : `Not ready: ${problems.length} problem(s).`);
  for (const p of problems) say(`not ready: ${p}`);
  if (!ready) {
    process.exitCode = 1;
    return;
  }
  if (!st.test && st.workspace.ledger) {
    const ledger = path.join(SKILL, "..", "atomize-extract-short-video", "kit", "ledger.py");
    const py = fs.existsSync(ledger) ? findPython() : null;
    if (!fs.existsSync(ledger)) say(`WARNING: used-clips list not updated: ${ledger} not found (install atomize-extract-short-video beside this skill, then run handover again)`);
    else if (!py) say(`WARNING: used-clips list not updated: no python3 or python on PATH (install Python 3, then run handover again)`);
    else {
      const r = run(py, [ledger, "set-status", st.sh, "--ids", st.ids.join(","), "--status", "made"]);
      say(r.code === 0 ? `used-clips list: ${st.ids.join(", ")} set to made` : `WARNING: used-clips list not updated: ${(r.stderr || r.stdout).trim()}`);
    }
  }
  for (const id of st.ids) {
    const f = planPath(st.mk, id);
    const pm = fs.existsSync(f) ? readPlan(f).music : null;
    say(`${id}: music ${pm ? `${path.basename(pm.file)} (${pm.source === "long-video" ? "the long video's own music" : pm.source === "library" ? "from the music library" : `generated${pm.service ? ` with ${pm.service}` : ""}`})` : "none"}`);
  }
  say(`handover ready: ${path.join(st.mk, "final")}`);
}

/**
 * While a background draft runs, `start`, `cut`, `joins`, `apply`, `stills` and a foreground `draft` stop: they would change or bundle the
 * data the run is rendering (`stills --approved` only records an OK, and goes on).
 */
function refuseWhileDrafting(st: State, cmd: string, flags: Record<string, unknown>) {
  if (isDraftChild(st.mk) || !["apply", "stills", "draft", "cut", "joins"].includes(cmd)) return;
  if (cmd === "stills" && flags.approved) return;
  if (cmd === "draft" && flags.background) return; // draftInBackground says so itself
  const bg = draftRunning(st);
  if (bg) throw new Error(`${bg}: \`${cmd}\` waits until it ends (the log ends with "draft run finished"; \`mk status SH\` shows it)`);
}

function draftRunning(st: State): string | null {
  return draftRunningIn(st.mk);
}

function draftRunningIn(mk: string): string | null {
  const log = path.join(mk, "draft-run.log");
  const o = liveDraftOwner(mk, fs.existsSync(log) ? fs.readFileSync(log, "utf8") : "");
  return o ? `drafts rendering in the background (pid ${o.pid}, log ${log})` : null;
}

function cmdStatus(st: State) {
  say(`run: ${st.mk}${st.test ? " (test run)" : ""}; look: ${st.style.name}; stills stop: ${st.stills_stop ? "on" : "off"}`);
  const bg = draftRunning(st);
  if (bg) say(bg);
  for (const id of st.ids) {
    const has = (f: string) => fs.existsSync(f);
    const d = path.join(studioOf(st), "src", "shorts", id, "data.json");
    const n = newest(st, id);
    const rev = latestReview(st, id);
    say(`${id}: cut ${has(cutPaths(st, id).json) ? "yes" : "no"}, plan ${has(planPath(st.mk, id)) ? "yes" : "no"}, applied ${has(d) ? "yes" : "no"}, ` +
      `stills ${st.stills_ok?.[id] ? `approved ${st.stills_ok[id].sheet}` : "not approved"}, ` +
      `newest ${n ? path.basename(n.file) : "none"}, review ${rev ? `${rev.verdict} (${rev.file})` : "none"}, fix rounds used ${st.rounds[id] ?? 0}` +
      `${st.series?.[id] ? ` (rebuild series r${st.series[id].n}, from v${st.series[id].base + 1})` : ""}` +
      `${st.user_fixes?.[id]?.length ? `, user-approved fixes ${st.user_fixes[id].map((x) => `v${x.version}`).join(", ")}` : ""}`);
  }
}

/**
 * The libraries: every media file with its credit and its tags (from `<file>.tags.txt` or the folder's index),
 * so the main session can pick b-roll by name and tags. `--frames` writes one frame of every video clip to
 * MK/library-frames/ to look at when the names and tags do not say enough.
 */
function cmdLibraries(st: State, flags: Record<string, unknown>) {
  const l = st.workspace.libraries;
  if (!l) {
    say("no libraries key under ## Shorts: no b-roll or sound effects (the default)");
    return;
  }
  const folders = libFolders(st);
  if (!folders.length) {
    say(`libraries: ${l} lists no folder or file that exists (paths resolve against ${st.workspace.root ?? "the workspace"}, then the file's folder)`);
    return;
  }
  const walk = (d: string): string[] => fs.statSync(d).isDirectory() ? fs.readdirSync(d).flatMap((n) => walk(path.join(d, n))) : [d];
  const MEDIA = /\.(mp4|mov|webm|wav|mp3|m4a|aac|png|jpe?g|svg)$/i;
  const VIDEO = /\.(mp4|mov|webm)$/i;
  const framesDir = path.join(st.mk, "library-frames");
  // a credits file in the workspace, next to the libraries file, so credits need not be written into a shared folder
  const wsCredits = fs.existsSync(l) && fs.statSync(l).isFile() ? ["CREDITS.md", "library-credits.md"].map((n) => path.join(path.dirname(l), n)).find((x) => fs.existsSync(x)) : undefined;
  const wsCreditText = wsCredits ? fs.readFileSync(wsCredits, "utf8") : null;
  const textOf = (f: string | undefined) => (f && fs.existsSync(f) ? fs.readFileSync(f, "utf8") : null);
  const rows = libraryEntries(l, st.workspace.root);
  for (const dir of folders) {
    const files = walk(dir).filter((f) => MEDIA.test(f));
    const base = fs.statSync(dir).isDirectory() ? dir : path.dirname(dir);
    const row = rows.find((e) => e.path === dir);
    const isMusic = Boolean(row && (row.kind === "music" || libsOf(st, "music").some((e) => e.path === dir)));
    const moods = isMusic ? libraryTracks(dir) : [];
    say(`${dir}: ${files.length} media file(s)${row?.label ? ` [${row.label}${row.kind !== "other" ? `: ${row.kind}` : ""}]` : ""}${row?.note ? `  (${row.note})` : ""}`);
    for (const f of files) {
      const here = path.dirname(f);
      const json = jsonIndexEntry(f, textOf(path.join(here, "index.json")));
      const side = textOf(`${f}.tags.txt`);
      const idx = LIBRARY_INDEX.map((n) => path.join(here, n)).find((x) => fs.existsSync(x));
      const tags = tagsFor(f, side, textOf(idx)) || json?.tags || "";
      const creditFile = [`${f}.credit.txt`, path.join(here, "CREDITS.md")].find((c) => fs.existsSync(c));
      const credit = creditFile ? `credit: ${relPosix(base, creditFile)}`
        : json?.credit ? `credit: index.json: ${json.credit}`
        : creditLineFor(f, wsCreditText) ? `credit: ${wsCredits}: ${creditLineFor(f, wsCreditText)}`
        : "no credit file: ask before using";
      let extra = "";
      if (VIDEO.test(f)) {
        try {
          const p = probe(f);
          if (p.width && p.height) {
            const share = Math.min(1, (p.height * 9) / 16 / p.width);
            // a stack's b-roll fills the whole top above the speaker's window (1080 x STACK.top)
            const top = Math.min(1, (p.height * CANVAS.w) / STACK.top / p.width);
            extra += `  ${p.width}x${p.height}, ${p.duration.toFixed(1)} s${share < 0.99 ? `, the 9:16 crop shows ${Math.round(share * 100)} % of the width (a stack's top, ${CANVAS.w}x${STACK.top}: ${Math.round(top * 100)} %)` : ""}`;
          }
        } catch {
          // unreadable: listed without its size
        }
      }
      if (flags.frames && VIDEO.test(f)) {
        const out = path.join(framesDir, `${path.relative(base, f).replace(/[\\/]/g, "__")}.jpg`);
        fs.mkdirSync(framesDir, { recursive: true });
        const at = String(Math.min(1, Math.max(0, probe(f).duration / 2)));
        // a grid of tenths, so media.focus can be read off the frame (x 0 left to 1 right, y 0 top to 1 bottom)
        const r = run("ffmpeg", ["-y", "-v", "error", "-ss", at, "-i", f, "-frames:v", "1", "-vf", "scale=480:-2,drawgrid=w=iw/10:h=ih/10:t=1:c=white@0.3", "-q:v", "4", out]);
        if (r.code === 0) extra += `  (frame with a grid of tenths: ${out})`;
        // a strip over the whole clip: footage moves, so the framing is read where the shot will play, not only at 1 s
        const sp = stripPlan(probe(f).duration);
        if (sp.times.length > 1) {
          const strip = out.replace(/\.jpg$/, "-strip.jpg");
          const r2 = run("ffmpeg", ["-y", "-v", "error", "-i", f, "-vf", stripFilter(sp), "-frames:v", "1", "-q:v", "4", strip]);
          if (r2.code === 0) extra += `  (strip, a frame every ${sp.step} s from 0 s, left to right then down: ${strip})`;
        }
        const luma = meanLuma(f, at);
        if (luma !== null && luma < 50) extra += `  dark (mean luma ${Math.round(luma)} of 255): if it reads murky on the stills, media.lift 0.1 to 0.2 brightens it gently`;
      }
      if (json?.faces) extra += "  shows faces: never as a real person";
      const tr = moods.find((t) => t.file === f);
      if (tr && (tr.mood || tr.duration)) extra += `  mood ${tr.mood || "unknown"}${tr.duration ? `, ${tr.duration.toFixed(0)} s` : ""}${tr.energy ? `, energy ${tr.energy}` : ""}`;
      say(`  ${relPosix(base, f)}${tags ? `  [${tags}]` : ""}  (${credit})${extra}`);
      if (json?.subject) say(`      ${json.subject.length > 160 ? `${json.subject.slice(0, 157)}...` : json.subject}`);
    }
  }
  say("plans name a file by its path inside one of these folders, or by an absolute path; frame a landscape clip with media.focus {x, y} on its subject (REF/plan-format.md, B-roll)");
  say("music: mk music SH ranks the long video's own music and this library's tracks per short; sound effects: mk sfx SH picks a file per role");
}

/** The mean brightness (0 to 255) of one frame at `at` seconds, or null when ffmpeg cannot measure it. */
function meanLuma(file: string, at: string): number | null {
  const r = run("ffmpeg", ["-v", "error", "-ss", at, "-i", file, "-frames:v", "1", "-vf", "scale=160:-2,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-", "-f", "null", "-"]);
  const m = /YAVG=([\d.]+)/.exec(r.stdout + r.stderr);
  return m ? Number(m[1]) : null;
}

// ---------------------------------------------------------------- main

/**
 * `mk look <package>`: a preview of a style package before any clip is approved: a hook frame, a stack frame and
 * a swatch board (colours, type sizes, its icons), rendered with the studio's runtime into one sheet. The studio
 * is a scratch copy (`--studio DIR`, else one in the temp folder, reused); the sheet goes to `--out DIR`, else
 * next to that studio.
 */
function cmdLook(pkg: string, flags: Record<string, unknown>) {
  const bad = checkPackage(pkg);
  if (bad.length) throw new Error(bad.join("\n"));
  const studio = typeof flags.studio === "string" ? path.resolve(flags.studio) : path.join(os.tmpdir(), "atomize-look-studio");
  setupStudio(studio, true);
  const style = installStyle(studio, pkg);
  say(`look: style package ${style.name}; studio ${studio}${style.parts?.length ? `; parts.tsx exports ${style.parts.join(", ")}` : ""}${style.icons ? `; ${style.icons} icon file(s)` : ""}`);
  for (const m of remotionMismatch(pkg, studio)) say(`warn: the style package was written for another Remotion: ${m}; its fonts and parts run on the studio's version`);
  installStudio(studio);
  const tc = typecheck(studio);
  if (tc) throw new Error(`the package does not typecheck in the studio:\n${tc}`);
  const outDir = typeof flags.out === "string" ? path.resolve(flags.out) : path.join(path.dirname(studio), `look-${style.name}`);
  const iconDir = path.join(studio, "public", "style", "icons");
  const icons = fs.existsSync(iconDir) ? fs.readdirSync(iconDir).filter((n) => /\.(svg|png|webp)$/i.test(n)).sort() : [];
  const boards = ["hook", "stack", "swatches"] as const;
  const jobs: StillJob[] = boards.map((b) => ({ comp: "look", frame: 0, out: path.join(outDir, `look-${b}.jpg`), props: { board: b, icons }, scale: 0.5 }));
  renderStills(studio, jobs, path.join(outDir, "look-job.json"));
  const sheet = path.join(outDir, `look-${style.name}.jpg`);
  contactSheet(jobs.map((j, k) => ({ file: j.out, label: boards[k] })), sheet, 3, 360, 640);
  say(`look sheet: ${sheet} (the hook frame, a stack frame, the swatches): show it to the user before the clips are made`);
}

/** The maker folder of a background draft child, so an error still releases its lock. */
let DRAFT_RUN_MK = "";

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const { pos, flags } = parseArgs(rest);
  if (!cmd || cmd === "help" || cmd === "--help") {
    say(fs.readFileSync(new URL(import.meta.url), "utf8").split("*/")[0].replace(/^#!.*\n\/\*\*?/, "").replace(/^ \* ?/gm, ""));
    return;
  }
  const sh = pos[0] ? path.resolve(pos[0]) : "";
  if (!sh || !fs.existsSync(sh)) throw new Error(`give the ${cmd === "look" ? "style package folder" : "shorts folder (SH)"} as an absolute path${sh ? `: ${sh} does not exist` : ""}`);
  if (cmd === "start") return cmdStart(sh, flags);
  if (cmd === "look") return cmdLook(sh, flags);
  const st = loadState(sh, flags.test === undefined ? undefined : Boolean(flags.test));
  if (isDraftChild(st.mk)) DRAFT_RUN_MK = st.mk;
  refuseWhileDrafting(st, cmd, flags);
  switch (cmd) {
    case "cut": return cmdCut(st, flags);
    case "joins": return cmdJoins(st, flags);
    case "plan": return cmdPlan(st, flags);
    case "apply": return cmdApply(st, flags);
    case "stills": return cmdStills(st, flags);
    case "draft": return cmdDraft(st, flags);
    case "check": return cmdCheck(st, flags);
    case "final": return cmdFinal(st, flags);
    case "post": return cmdPost(st, flags);
    case "credits": cmdCredits(st); return;
    case "page": cmdPage(st); return;
    case "handover": return cmdHandover(st);
    case "status": return cmdStatus(st);
    case "libraries": return cmdLibraries(st, flags);
    case "music": return cmdMusic(st, flags);
    case "sfx": return cmdSfx(st, flags);
    default: throw new Error(`unknown command ${cmd} (help lists them)`);
  }
}

main().catch((e) => {
  process.stderr.write(`error: ${e instanceof Error ? e.message : String(e)}\n`);
  if (process.env.MK_DRAFT_RUN) {
    process.stdout.write(`draft run finished with an error ${new Date().toISOString()}\n`);
    if (DRAFT_RUN_MK) releaseDraftRun(DRAFT_RUN_MK, process.env.MK_DRAFT_TOKEN);
  }
  process.exit(1);
});
