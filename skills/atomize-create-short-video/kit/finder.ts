/**
 * Reading the finder's output (atomize-extract-short-video): index.md's closing lines and each clip.json.
 * Read only: the maker never edits the finder's files, except adding its own section to the review page.
 */
import fs from "node:fs";
import path from "node:path";
import { readJson } from "./util";

export type Index = { picks: string[]; backups: string[]; approved: { by: string; date: string } | null };

export function parseIndex(text: string): Index {
  const out: Index = { picks: [], backups: [], approved: null };
  for (const raw of text.split("\n")) {
    const m = /^(picks|backups|approved):\s*(.*)$/.exec(raw.trim());
    if (!m) continue;
    if (m[1] === "approved") {
      const a = /^(user|auto)\s+(\d{4}-\d{2}-\d{2})$/.exec(m[2].trim());
      out.approved = a ? { by: a[1], date: a[2] } : null;
    } else {
      out[m[1] as "picks" | "backups"] = m[2].split(",").map((x) => x.trim()).filter(Boolean);
    }
  }
  return out;
}

export type ApprovalResult = { ok: boolean; index: Index; problems: string[] };

/** Calling the maker is the go-ahead, but only for picks the user (or auto) approved in the finder. */
export function checkApproval(sh: string): ApprovalResult {
  const f = path.join(sh, "index.md");
  const problems: string[] = [];
  if (!fs.existsSync(f)) {
    return { ok: false, index: { picks: [], backups: [], approved: null }, problems: [`no index.md in ${sh}: run the finder first`] };
  }
  const index = parseIndex(fs.readFileSync(f, "utf8"));
  if (!index.approved) problems.push("index.md has no `approved:` line: the picks are not approved yet (finder: approve)");
  if (!index.picks.length) problems.push("index.md lists no picks");
  for (const id of index.picks) if (!clipFolder(sh, id)) problems.push(`${id}: no clip folder with clip.json`);
  return { ok: problems.length === 0, index, problems };
}

export function clipFolder(sh: string, id: string): string | null {
  if (!fs.existsSync(sh)) return null;
  const hits = fs.readdirSync(sh).filter((n) => n.startsWith(`${id}-`) && fs.existsSync(path.join(sh, n, "clip.json"))).sort();
  return hits.length ? path.join(sh, hits[0]) : null;
}

export type Piece = { n: number; start: number; end: number; cut_in: number; cut_out: number; start_frame: number; end_frame: number; text: string };
export type SyncShift = { from: number; to: number; shift_s: number; shift_frames: number };
export type ClipWord = { w: string; s: number; e: number; clip_s: number; clip_e: number };

export type Clip = {
  id: string;
  status: string;
  hook_title: string;
  payoff: string;
  topic: string;
  duration_s: number;
  fps: number;
  sources: { words?: string; video?: string; footage?: string | null; picture?: string | null; script?: string | null; research?: string[] };
  pieces: Piece[];
  joins: { after_piece: number; why: string }[];
  sync: SyncShift[];
  words: ClipWord[];
  text: string;
  hash: string;
  brief: { about?: string; key_words?: string[]; payoff_words?: string[]; graphic_moments?: { words: string; idea: string }[]; rule?: string };
  face: { x: number; y: number; method?: string };
  [k: string]: unknown;
};

export function readClip(sh: string, id: string): Clip {
  const d = clipFolder(sh, id);
  if (!d) throw new Error(`${id}: no clip folder in ${sh}`);
  return readJson<Clip>(path.join(d, "clip.json"));
}

/** The picture to cut from: the clean footage when there is one, else the long video. */
export function pictureSource(c: Clip, override?: string | null): { file: string; kind: "footage" | "video" } {
  if (override) return { file: override, kind: "footage" };
  const f = c.sources.footage;
  if (f && fs.existsSync(f) && c.sources.picture !== "video") return { file: f, kind: "footage" };
  if (c.sources.video && fs.existsSync(c.sources.video)) return { file: c.sources.video, kind: "video" };
  throw new Error(`${c.id}: neither the clean footage nor the video exists (${f ?? "none"}, ${c.sources.video ?? "none"})`);
}

export type LongWord = { w: string; s: number; e: number };

/**
 * The long video's words (the finder's words file: clip.json `sources.words`, else `inputs.words` in the finder's
 * inputs.json, else the finder's own SH/words.json), as `[{w, s, e}]` on the long video's timeline, or null when there is none to read. Accepts a list
 * or `{words: [...]}`, with `s`/`e` or `start`/`end`.
 */
export function longWords(c: Clip, sh?: string): LongWord[] | null {
  const cands = [c.sources?.words];
  if (sh) {
    try {
      const inp = readJson<any>(path.join(sh, "inputs.json"), {});
      cands.push(inp?.inputs?.words, inp?.words, path.join(sh, "words.json"));
    } catch {
      // no inputs
    }
  }
  for (const f of cands) {
    if (typeof f !== "string" || !f || !fs.existsSync(f)) continue;
    try {
      const d = readJson<any>(f);
      const list = Array.isArray(d) ? d : Array.isArray(d?.words) ? d.words : null;
      if (!list) continue;
      const out = list.map((w: any) => ({ w: String(w.w ?? w.word ?? w.text ?? ""), s: Number(w.s ?? w.start), e: Number(w.e ?? w.end) }))
        .filter((w: LongWord) => Number.isFinite(w.s) && Number.isFinite(w.e));
      if (out.length) return out.sort((a: LongWord, b: LongWord) => a.s - b.s);
    } catch {
      // unreadable: try the next
    }
  }
  return null;
}

/**
 * Where the next word after the clip's last word starts in the long video (timeline seconds): Infinity when the
 * clip ends the video, null without the long video's words. Pure: tested.
 */
export function nextWordStart(c: Clip, words: LongWord[] | null): number | null {
  if (!words) return null;
  const last = c.words[c.words.length - 1];
  if (!last) return null;
  const n = words.find((w) => w.s > last.s + 1e-3 && w.e > last.e - 1e-3);
  return n ? n.s : Infinity;
}
