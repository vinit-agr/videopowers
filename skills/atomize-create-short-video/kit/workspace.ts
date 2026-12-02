/**
 * The content workspace (the folder with videopowers.md), its `## Shorts` keys and the shorts settings.
 * The same keys and settings file the finder reads; the maker adds its own keys (see references/workspace-settings.md).
 */
import fs from "node:fs";
import path from "node:path";
import { END, JOINS, SOUND } from "../templates/studio/src/runtime/defaults";
import { readJson } from "./util";

export const KEYS: Record<string, string> = {
  "style package": "style_package",
  "shorts settings": "settings",
  "shorts notes": "notes",
  "shorts ledger": "ledger",
  "shorts feedback log": "feedback_log",
  libraries: "libraries",
  profile: "profile",
  "video service": "video_service",
  "music service": "music_service",
};
/** Keys whose value is a name, not a path. */
const NAME_KEYS = new Set(["video_service", "music_service"]);
const DEFAULT_FILES: Record<string, string> = {
  settings: "shorts-settings.json",
  notes: "shorts-notes.md",
  ledger: "shorts-ledger.csv",
};

export type Keys = { root: string | null; [key: string]: string | null | undefined };

export function findWorkspace(start: string): string | null {
  let d = path.resolve(start);
  if (fs.existsSync(d) && fs.statSync(d).isFile()) d = path.dirname(d);
  for (;;) {
    if (fs.existsSync(path.join(d, "videopowers.md"))) return d;
    const up = path.dirname(d);
    if (up === d) return null;
    d = up;
  }
}

/** The `- name: path` lines under `## Shorts` (only that section), as absolute paths. */
export function workspaceKeys(root: string | null): Keys {
  const out: Keys = { root };
  if (!root) return out;
  const text = fs.readFileSync(path.join(root, "videopowers.md"), "utf8");
  let inShorts = false;
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (/^##\s/.test(line)) {
      inShorts = /^##\s+shorts\b/i.test(line);
      continue;
    }
    if (!inShorts) continue;
    const m = /^- ([a-z -]+):\s*(\S.*)$/.exec(line);
    if (!m || !KEYS[m[1]]) continue;
    const k = KEYS[m[1]];
    out[k] = NAME_KEYS.has(k) ? m[2].trim() : path.resolve(root, m[2].trim().split(/\s+/)[0]);
  }
  for (const [k, name] of Object.entries(DEFAULT_FILES)) {
    if (!out[k] && fs.existsSync(path.join(root, name))) out[k] = path.join(root, name);
  }
  return out;
}

export type Settings = {
  /**
   * structure, reward, motion: what `mk plan` proposes for every short (a plan may still choose otherwise):
   * structure "stack" (the default) or "classic", reward "graphics" or "speaker" (stack only), motion "playful"
   * (the default) or "calm". `mk plan` proposes the classic structure for a short the stack cannot frame.
   */
  maker: {
    stills_stop: boolean; max_pause_s: number; keep_pause_s: number; fix_rounds: number; framing_step: number; structure: string; reward: string; motion: string;
    /** The picture at a join: "cut", or "dissolve:N" (N frames, the outgoing frame held; JOINS.dissolveFrames by default). */
    join?: string;
    /** The sound's fade at a quiet join edge, seconds (a word right at the cut gets JOINS.tightFadeSec). */
    join_fade_s?: number;
  };
  /** A number and its unit are never split: always on, so an old `keep_number_with_unit` key is read past. */
  captions: { max_words: number; max_chars: number; break_gap: number; case: string };
  /**
   * audience_words: words for the people the shorts are for (a niche, a role, a place) that a hook title may use
   * although the clip never says them; numbers and claims still come from the clip.
   */
  hook: { max_chars: number; hold: number; audience_words?: string[] };
  audio: { lufs: number; true_peak: number };
  /**
   * tail_s: seconds of the speaker's own footage after the last word (at most END.tailMaxSec, never into the next
   * word); sound_fade_s: the sound's fade-out over the tail; fade_s: the whole frame's ease to the stage colour at
   * the very end (0: none; never on a loop).
   */
  end: { mode: string; line: string; sub: string; dur: number; thumbnail?: string; note?: string; tail_s?: number; sound_fade_s?: number; fade_s?: number };
  /**
   * The mix (references/sound.md): music_db, the music's level under the speech during words (dB); music_lift_db,
   * its rise in pauses; music_fade_in_s (0 for an energetic hook); sfx_db, a sound effect's level under the speech;
   * sfx_min_gap_s, at most about one sound effect per this many seconds; sfx (false: propose none).
   */
  sound: { music_db: number; music_lift_db: number; music_fade_in_s: number; sfx_db: number; sfx_min_gap_s: number; sfx: boolean };
  platforms: string[];
  hashtags: string[];
  fixes: Record<string, string>;
};

export const DEFAULT_SETTINGS: Settings = {
  maker: { stills_stop: true, max_pause_s: 0.5, keep_pause_s: 0.3, fix_rounds: 2, framing_step: 1.06, structure: "stack", reward: "graphics", motion: "playful", join: `dissolve:${JOINS.dissolveFrames}`, join_fade_s: JOINS.quietFadeSec },
  captions: { max_words: 4, max_chars: 26, break_gap: 0.35, case: "as-said" },
  hook: { max_chars: 40, hold: 3.2, audience_words: [] },
  audio: { lufs: -14, true_peak: -1 },
  end: { mode: "", line: "", sub: "", dur: 0, thumbnail: "", tail_s: END.tailSec, sound_fade_s: END.soundFadeSec, fade_s: END.fadeSec },
  sound: { music_db: SOUND.musicDb, music_lift_db: SOUND.liftDb, music_fade_in_s: SOUND.fadeInSec, sfx_db: SOUND.sfxDb, sfx_min_gap_s: SOUND.sfxMinGapSec, sfx: true },
  platforms: ["youtube-shorts", "instagram-reels", "tiktok", "linkedin"],
  hashtags: [],
  fixes: {},
};

function merge<T>(base: T, over: any): T {
  const out: any = Array.isArray(base) ? [...(base as any)] : { ...(base as any) };
  for (const [k, v] of Object.entries(over || {})) {
    if (k.startsWith("_")) continue;
    const b = (base as any)[k];
    if (v && typeof v === "object" && !Array.isArray(v) && b && typeof b === "object" && !Array.isArray(b)) out[k] = merge(b, v);
    else out[k] = v;
  }
  return out;
}

export function loadSettings(keys: Keys): Settings {
  const f = keys.settings;
  const data = f && fs.existsSync(f) ? readJson(f) : {};
  const s = merge(DEFAULT_SETTINGS, data);
  s.captions.max_words = Math.max(1, Math.min(4, Number(s.captions.max_words) || 4));
  s.maker.fix_rounds = Math.max(0, Math.min(2, Number(s.maker.fix_rounds)));
  // the loudness target is never looser than -1 dBTP
  s.audio.true_peak = Math.min(-1, Number(s.audio.true_peak));
  // the close: a tail of at most END.tailMaxSec, fades no longer than about a second
  const num = (v: unknown, d: number) => (Number.isFinite(Number(v)) ? Number(v) : d);
  s.end.tail_s = Math.max(0, Math.min(END.tailMaxSec, num(s.end.tail_s, END.tailSec)));
  s.maker.join_fade_s = Math.max(JOINS.tightFadeSec, Math.min(0.15, num(s.maker.join_fade_s, JOINS.quietFadeSec)));
  s.hook.audience_words = Array.isArray(s.hook.audience_words) ? s.hook.audience_words.map(String).map((w: string) => w.trim()).filter(Boolean) : [];
  s.end.sound_fade_s = Math.max(0, Math.min(1, num(s.end.sound_fade_s, END.soundFadeSec)));
  s.end.fade_s = Math.max(0, Math.min(1, num(s.end.fade_s, END.fadeSec)));
  // the mix: the music always under the speech, the sound effects soft
  s.sound.music_db = Math.min(-6, num(s.sound.music_db, SOUND.musicDb));
  s.sound.music_lift_db = Math.max(0, Math.min(10, num(s.sound.music_lift_db, SOUND.liftDb)));
  s.sound.music_fade_in_s = Math.max(0, Math.min(SOUND.fadeInMaxSec, num(s.sound.music_fade_in_s, SOUND.fadeInSec)));
  s.sound.sfx_db = Math.min(-6, num(s.sound.sfx_db, SOUND.sfxDb));
  s.sound.sfx_min_gap_s = Math.max(1, num(s.sound.sfx_min_gap_s, SOUND.sfxMinGapSec));
  s.sound.sfx = s.sound.sfx !== false;
  return s;
}

export type EndMode = "loop" | "cta" | "thumbnail" | "note";

/** A settings or notes word for an ending, as a mode: "card" and "end card" are the thumbnail card, "pill" the text line. */
export function endModeName(v: unknown): EndMode | null {
  const t = String(v ?? "").trim().toLowerCase().replace(/[\s_]+/g, "-");
  if (t === "loop") return "loop";
  if (["cta", "pill", "text", "call-to-action", "line"].includes(t)) return "cta";
  if (["thumbnail", "card", "end-card", "thumbnail-card"].includes(t)) return "thumbnail";
  if (["note", "small-note", "corner-note", "quiet-note"].includes(t)) return "note";
  return null;
}

/** The end of a short from the settings alone: `end.mode`, else the note. */
export function endMode(s: Settings): EndMode {
  return endModeName(s.end.mode) ?? "note";
}

/**
 * The ending the shorts notes ask for, or null: the list item or paragraph about the end ("End: ...",
 * "Ending: ...") that names the note ("no end card", "note ending", "watch full", "link in description"), a
 * thumbnail (card), a call to action (pill) or a loop. "No end card" or "note ending" anywhere in the notes counts
 * too. A thumbnail wins over a loop and over a "watch the full video" line in the same note (that is the card's
 * line); an explicit "no (end) card" wins over all.
 */
export function endFromNotes(text: string): EndMode | null {
  const blocks: string[] = [];
  let cur = "";
  for (const raw of text.split("\n")) {
    const item = /^\s*([-*]|\d+\.)\s+/.test(raw) || /^\s*#/.test(raw) || !raw.trim();
    if (item) {
      if (cur) blocks.push(cur);
      cur = raw.trim() ? raw.trim() : "";
    } else cur += ` ${raw.trim()}`;
  }
  if (cur) blocks.push(cur);
  const about = blocks.filter((b) => /^(?:[-*]|\d+\.)?\s*(?:\*\*)?(?:the\s+)?(?:end|ending|endings|end card|outro)\b/i.test(b.replace(/^#+\s*/, "")));
  const noCard = /\bno (?:end[- ]?)?card\b|\bnote ending\b|\bending:?\s*(?:the\s+)?note\b|\b(?:small|quiet|corner) note\b/i;
  for (const b of about) {
    if (noCard.test(b)) return "note";
    if (/thumbnail/i.test(b)) return "thumbnail";
    if (/call to action|\bcta\b|\bpill\b/i.test(b)) return "cta";
    if (/watch (?:the )?full|link in (?:the )?description/i.test(b)) return "note";
    if (/\bloop/i.test(b)) return "loop";
  }
  if (blocks.some((b) => /\bno end[- ]?card\b|\bnote ending\b/i.test(b))) return "note";
  return null;
}

/** The ending the workspace wants: the settings' `end.mode`, else the shorts notes, else the note. */
export function endPreference(s: Settings, notes: string | null | undefined): { mode: EndMode; from: "settings" | "shorts notes" | "default" } {
  const set = endModeName(s.end.mode);
  if (set) return { mode: set, from: "settings" };
  const fromNotes = notes ? endFromNotes(notes) : null;
  if (fromNotes) return { mode: fromNotes, from: "shorts notes" };
  return { mode: "note", from: "default" };
}

/**
 * The long video's thumbnail for a thumbnail ending from the settings: `end.thumbnail` (relative to the workspace
 * root, or absolute). Null when unset or missing. `mk start --thumbnail <file>` wins over it (cli.ts).
 */
export function thumbnailFile(s: Settings, root: string | null): string | null {
  const c = s.end.thumbnail;
  if (typeof c !== "string" || !c) return null;
  const p = path.isAbsolute(c) ? c : path.resolve(root || process.cwd(), c);
  return fs.existsSync(p) && fs.statSync(p).isFile() ? p : null;
}

/** What a libraries row holds, from its label: music, sound effects, b-roll, or anything else. */
export type LibraryKind = "music" | "sfx" | "broll" | "other";

/** A row's label as a kind: "music", "SFX set", "Sound effects", "B-roll", ... Pure: tested. */
export function libraryKind(label: string): LibraryKind {
  const t = label.toLowerCase();
  if (/\bmusic\b|\bscore\b|soundtrack|\bcues?\b/.test(t)) return "music";
  if (/\bsfx\b|sound ?effects?|\bsounds\b|foley/.test(t)) return "sfx";
  if (/b-?roll|\bclips?\b|footage|stock video/.test(t)) return "broll";
  return "other";
}

/** One existing path the `libraries` key gives, with its row's label, kind and note (a licence or notes cell). */
export type LibraryEntry = { path: string; label: string; kind: LibraryKind; note: string };

/**
 * The paths the `libraries` key gives, with what each row says about them. A folder key is itself (kind "other").
 * In a file, a row's label is the list item's name (`- Music: assets/music`) or a table row's first cell that is
 * not a path (`| music | assets/music | licence |`); the cells after the path are its note. A path may be
 * followed by words in brackets (`assets/music (index.json, cue map)`). Pure on the file system: tested.
 */
export function libraryEntries(lib: string | null | undefined, root: string | null): LibraryEntry[] {
  if (!lib || !fs.existsSync(lib)) return [];
  if (fs.statSync(lib).isDirectory()) return [{ path: lib, label: "", kind: "other", note: "" }];
  const out: LibraryEntry[] = [];
  const resolve = (raw: string): string | null => {
    let c = raw.trim().replace(/^["'<(]+|[>"')]+$/g, "").replace(/[.,;:]+$/, "");
    // a path followed by words in brackets: "assets/music (index.json, cue map)"
    c = c.replace(/\s+\([^)]*\)?\s*$/, "").trim();
    if (!c || /^https?:/i.test(c) || /\s{2,}/.test(c)) return null;
    for (const base of [root, path.dirname(lib)].filter(Boolean) as string[]) {
      const p = path.isAbsolute(c) ? c : path.resolve(base, c);
      if (fs.existsSync(p)) return p;
    }
    return null;
  };
  const push = (p: string, label: string, note: string) => {
    if (out.some((e) => e.path === p)) return;
    out.push({ path: p, label: label.trim(), kind: libraryKind(label), note: note.trim() });
  };
  for (const raw of fs.readFileSync(lib, "utf8").split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const plain = line.replace(/^[-*]\s+/, "");
    const lab = /^([^:/\\`|]+):\s+/.exec(plain);
    const ticks = [...line.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
    if (ticks.length && !line.startsWith("|")) {
      for (const t of ticks) {
        const p = resolve(t);
        if (p) push(p, lab ? lab[1] : line.replace(/`[^`]*`/g, " ").replace(/^[-*]\s+/, ""), "");
      }
      continue;
    }
    if (line.startsWith("|")) {
      const cells = line.split("|").map((c) => c.trim()).filter((c, i, a) => !(i === 0 && c === "") && !(i === a.length - 1 && c === ""));
      if (cells.every((c) => /^:?-+:?$/.test(c) || !c)) continue;
      const k = cells.findIndex((c) => resolve(c.replace(/`/g, "")));
      if (k < 0) continue;
      const label = cells.slice(0, k).join(" ") || "";
      push(resolve(cells[k].replace(/`/g, ""))!, label, cells.slice(k + 1).join("; "));
      // more paths in the same row
      for (const c of cells.slice(k + 1)) {
        const p = resolve(c.replace(/`/g, ""));
        if (p) push(p, label, "");
      }
      continue;
    }
    const named = /^[^:/\\]+:\s+(.+)$/.exec(plain);
    const p = resolve(named ? named[1] : plain);
    if (p) push(p, lab ? lab[1] : "", "");
  }
  return out;
}

/**
 * The folders the `libraries` key gives. A folder is itself. A file lists folders (or single files), one per
 * line, in any of these forms: a bare path, a list item (`- sfx/`, `- B-roll: media/broll`), a path in
 * backticks anywhere on the line, or a markdown table whose cells hold paths. A relative path resolves against
 * the workspace root first, then the file's own folder; paths that do not exist are left out.
 */
export function libraryFolders(lib: string | null | undefined, root: string | null): string[] {
  if (!lib || !fs.existsSync(lib)) return [];
  if (fs.statSync(lib).isDirectory()) return [lib];
  const out: string[] = [];
  const add = (raw: string) => {
    const c = raw.trim().replace(/^["'<(]+|[>"')]+$/g, "").replace(/[.,;:]+$/, "");
    if (!c || /^https?:/i.test(c) || /\s{2,}/.test(c)) return;
    for (const base of [root, path.dirname(lib)].filter(Boolean) as string[]) {
      const p = path.isAbsolute(c) ? c : path.resolve(base, c);
      if (fs.existsSync(p)) {
        if (!out.includes(p)) out.push(p);
        return;
      }
    }
  };
  for (const raw of fs.readFileSync(lib, "utf8").split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const ticks = [...line.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
    ticks.forEach(add);
    if (ticks.length) continue;
    if (line.startsWith("|")) {
      line.split("|").map((c) => c.trim()).filter((c) => c && !/^:?-+:?$/.test(c)).forEach(add);
      continue;
    }
    const item = line.replace(/^[-*]\s+/, "");
    const named = /^[^:/\\]+:\s+(.+)$/.exec(item);
    add(named ? named[1] : item);
  }
  // a path followed by words in brackets ("assets/music (index.json, cue map)") counts too
  for (const e of libraryEntries(lib, root)) if (!out.includes(e.path)) out.push(e.path);
  return out;
}

/**
 * A library file's tags: its `<file>.tags.txt`, else the line naming it in the folder's index (`index.md`,
 * `INDEX.md`, `index.csv` or `tags.csv`, a list or a table row), without the file name. "" when none. Pure on texts: tested.
 */
export function tagsFor(file: string, sidecar: string | null, index: string | null): string {
  if (sidecar && sidecar.trim()) return sidecar.trim().replace(/\s+/g, " ");
  if (!index) return "";
  const name = file.split(/[\\/]/).pop()!;
  const line = index.split("\n").find((l) => l.includes(name));
  if (!line) return "";
  return line.replace(name, " ").replace(/[`|*]/g, " ").replace(/^\s*[-,;:]+|[-,;:]+\s*$/g, "").replace(/^[\s,;:-]+/, "").replace(/\s+/g, " ").trim();
}

export const LIBRARY_INDEX = ["index.md", "INDEX.md", "index.csv", "tags.csv"];

/** One file's entry in a folder's `index.json`: its tags, subject, credit (licence) and whether it shows faces. */
export type JsonIndexEntry = { tags: string; subject: string; credit: string; faces: boolean | null };

/**
 * A library file's entry in the folder's `index.json` (a `clips`, `files` or `items` list, a bare list, or an
 * object keyed by file name), matched on `file` (or `path`, `name`) by its name. Tags from `tags` (a list or a
 * text) or `keywords`; the subject from `subject` (or `description`); the credit from `credit`, else `licence`
 * (or `license`) with `source` or `author` when there. null when the index has no entry for it or is not JSON. Pure: tested.
 */
export function jsonIndexEntry(file: string, json: string | null): JsonIndexEntry | null {
  if (!json) return null;
  let d: any;
  try {
    d = JSON.parse(json);
  } catch {
    return null;
  }
  const name = file.split(/[\\/]/).pop()!;
  const list: any[] = Array.isArray(d) ? d : Array.isArray(d?.clips) ? d.clips : Array.isArray(d?.files) ? d.files : Array.isArray(d?.items) ? d.items
    : d && typeof d === "object" ? Object.entries(d).filter(([, v]) => v && typeof v === "object" && !Array.isArray(v)).map(([k, v]) => ({ file: k, ...(v as object) })) : [];
  const e = list.find((x) => x && typeof x === "object" && [x.file, x.path, x.name].some((f) => typeof f === "string" && f.split(/[\\/]/).pop() === name));
  if (!e) return null;
  const str = (v: unknown) => (Array.isArray(v) ? v.map(String).join(", ") : typeof v === "string" ? v : "");
  const lic = str(e.licence ?? e.license);
  const by = str(e.source ?? e.author);
  return {
    tags: str(e.tags ?? e.keywords).replace(/\s+/g, " ").trim(),
    subject: str(e.subject ?? e.description).replace(/\s+/g, " ").trim(),
    credit: str(e.credit) || [lic, by].filter(Boolean).join(", "),
    faces: typeof e.faces === "boolean" ? e.faces : null,
  };
}

/** The line of a credits file that names a library file, without the name and list marks; "" when none. Pure: tested. */
export function creditLineFor(file: string, credits: string | null): string {
  if (!credits) return "";
  const name = file.split(/[\\/]/).pop()!;
  const line = credits.split("\n").find((l) => l.includes(name));
  return line ? line.replace(name, " ").replace(/[`|*]/g, " ").replace(/^[\s,;:-]+|[\s,;:-]+$/g, "").replace(/\s+/g, " ").trim() : "";
}
