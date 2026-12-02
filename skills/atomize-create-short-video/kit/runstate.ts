/**
 * The run's own bookkeeping, kept in MK/state.json by the CLI: the user's OK on the stills, the rebuild series of
 * each short (the user's OK on new stills after drafts starts a new series with its own fix rounds), the background draft
 * log, and what a cut was made from. Pure or file-local helpers: tested.
 */
import fs from "node:fs";
import path from "node:path";

/** The user's OK on a short's stills sheet: which sheet, when it was written, who approved it and when. */
export type StillsOk = { sheet: string; mtime: number; date: string; by: string; note?: string };

/** A rebuild series: `n` counts from 1 (the first plan); `base` is the last draft version before it began. */
export type Series = { n: number; base: number; date: string };

const sheetsIn = (dir: string) => (fs.existsSync(dir) ? fs.readdirSync(dir).filter((x) => /^sheet-.*\.jpg$/.test(x)) : []);

/** The newest sheet's file name in a stills folder (by time written), or null. */
export function newestSheetName(dir: string): string | null {
  const s = sheetsIn(dir).sort((a, b) => fs.statSync(path.join(dir, a)).mtimeMs - fs.statSync(path.join(dir, b)).mtimeMs);
  return s.pop() ?? null;
}

/**
 * Records the user's OK on a short's stills: the sheet named by `tag` (sheet-<tag>.jpg), else the newest sheet.
 * Throws when there is no such sheet.
 */
export function approveStills(dir: string, by: string, date: string, tag?: string, note?: string): StillsOk {
  const sheet = tag ? `sheet-${tag}.jpg` : newestSheetName(dir);
  if (!sheet || !fs.existsSync(path.join(dir, sheet))) throw new Error(tag ? `no ${path.join(dir, `sheet-${tag}.jpg`)}` : `no stills sheet in ${dir} (run stills first)`);
  return { sheet, mtime: fs.statSync(path.join(dir, sheet)).mtimeMs, date, by, ...(note ? { note } : {}) };
}

/**
 * Why the newest stills sheet is not the one the user approved, or null when it is. `draft` prints it as a
 * warning when the stills stop is on: a change after the OK (a newer sheet, or the approved sheet written again)
 * goes back to the user, or the main session says why it needs no new OK.
 */
export function approvalProblem(dir: string, ok: StillsOk | null | undefined): string | null {
  const newest = newestSheetName(dir);
  if (!newest) return "no stills sheet yet: run stills and show the user the sheets before the drafts";
  if (!ok) return `the stills (${newest}) were never approved: show the user the sheets, then record their OK with mk stills SH --approved --by "<the user's name>" --note "<their words>"`;
  if (!fs.existsSync(path.join(dir, ok.sheet))) return `the approved ${ok.sheet} is gone; the newest is ${newest}: show it to the user and approve it`;
  if (ok.sheet !== newest) return `${newest} is newer than the approved ${ok.sheet}: show the user what changed and record their new OK (mk stills SH --ids <id> --approved --by "<the user's name>" --note "<their words>"), or tell the user why it needs none`;
  if (Math.abs(fs.statSync(path.join(dir, ok.sheet)).mtimeMs - ok.mtime) > 1) return `${ok.sheet} was written again after the OK (stills --tag over it): show it to the user and approve it again`;
  return null;
}

/**
 * The stills stop at draft time: the first draft of a series needs its newest stills sheet approved by the user;
 * later drafts (fix rounds) only warn. Null when the draft may go ahead.
 */
export function stillsGateProblem(dir: string, ok: StillsOk | null | undefined, lastDraft: number, base: number): string | null {
  if (lastDraft > base) return null;
  return approvalProblem(dir, ok);
}

/**
 * The user's own words for a step only they can allow (`what`): who said it and their words, both given, never a
 * default.
 */
export function userWords(by: unknown, note: unknown, what: string): { by: string; note: string } {
  const b = typeof by === "string" ? by.trim() : "";
  const n = typeof note === "string" ? note.trim() : "";
  if (!b || !n) {
    throw new Error(`${what} needs the user's own words: pass --by "<the user's name>" and --note "<their words>". ` +
      `Never decide it yourself: ask the user and wait for their answer.`);
  }
  return { by: b, note: n };
}

/** `stills --approved` records only the user's OK: never approve stills yourself. */
export function approvalBy(by: unknown, note: unknown): { by: string; note: string } {
  return userWords(by, note, "stills --approved (the user's OK on the sheets)");
}

/**
 * The series after a stills OK (`stills --approved`): a new one when the short has drafts made since the current
 * series began and the approved sheet is newer than the newest draft (new stills: a rebuild, which gets its own fix
 * rounds and its reviewer only the reviews since), else the current one unchanged. Approving the same sheet again
 * never starts one.
 */
export function nextSeries(cur: Series | null | undefined, lastDraft: number, date: string, sheetIsNewer = true): Series | null {
  const base = cur?.base ?? 0;
  if (lastDraft <= base || !sheetIsNewer) return cur ?? null;
  return { n: (cur?.n ?? 1) + 1, base: lastDraft, date };
}

/**
 * The highest draft version this series may render without the user: its first draft, `fixRounds` fix rounds,
 * and one more per user-approved fix made in this series.
 */
export function draftLimit(base: number, fixRounds: number, userFixVersions: number[]): number {
  return base + 1 + fixRounds + userFixVersions.filter((v) => v > base).length;
}

/** The fix rounds a draft version uses in its series (0 for the series' first draft). */
export const roundsUsed = (version: number, base: number) => Math.max(0, version - 1 - base);

/** The review files (review-vN.json) of this series, oldest first. */
export function reviewsSince(names: string[], base: number): string[] {
  return names.map((n) => ({ n, m: /^review-v(\d+)\.json$/.exec(n) })).filter((x) => x.m && Number(x.m[1]) > base)
    .sort((a, b) => Number(a.m![1]) - Number(b.m![1])).map((x) => x.n);
}

/**
 * Which run a command acts on: --test the test run, else the real run (maker/). With no --test and only a test
 * run, that one; with both, the real run and a note that the test run needs --test. Pure: tested.
 */
export function pickRun(test: boolean | undefined, real: boolean, testRun: boolean): { test: boolean | null; note?: string } {
  if (test !== undefined) return { test: (test ? testRun : real) ? test : null };
  if (real) return { test: false, ...(testRun ? { note: "note: a test run exists too (maker-test/): this acts on the real run; pass --test for the test run" } : {}) };
  return { test: testRun ? true : null };
}

/**
 * Whether a background draft run is still going: its pid is alive and its log does not end with "draft run
 * finished" (a run that ended, even with an error, says so; its pid may since belong to another process).
 */
export function runIsLive(pid: number, log: string, isAlive: (pid: number) => boolean = pidAlive): boolean {
  if (!Number.isFinite(pid) || pid <= 0) return false;
  if (/draft run finished[^\n]*\s*$/.test(log)) return false;
  return isAlive(pid);
}

function pidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
}

/**
 * Moves a non-empty log aside before a new run writes it (`draft-run.log` -> `draft-run-<time>.log`, the time it
 * was last written), so an earlier run's log is never lost. Returns the new name, or null when there was nothing to keep.
 */
export function rotateLog(file: string): string | null {
  if (!fs.existsSync(file) || fs.statSync(file).size === 0) return null;
  const stamp = new Date(fs.statSync(file).mtimeMs).toISOString().replace(/\.\d+Z$/, "Z").replace(/:/g, "-");
  const ext = path.extname(file);
  let out = path.join(path.dirname(file), `${path.basename(file, ext)}-${stamp}${ext}`);
  for (let k = 2; fs.existsSync(out); k++) out = path.join(path.dirname(file), `${path.basename(file, ext)}-${stamp}-${k}${ext}`);
  fs.renameSync(file, out);
  return out;
}

/**
 * What changed between the files a cut was made from and the files a cut would use now (after a skill update,
 * a new --footage, or footage with no sound now taking it from the long video): one line each, empty when none.
 */
export function cutSourceChange(made: { picture: string; audio: string }, now: { picture: string; audio: string }): string[] {
  const out: string[] = [];
  if (path.resolve(made.picture) !== path.resolve(now.picture)) out.push(`the picture was cut from ${made.picture}; a new cut takes it from ${now.picture}`);
  if (path.resolve(made.audio) !== path.resolve(now.audio)) out.push(`the sound was cut from ${made.audio}; a new cut takes it from ${now.audio}`);
  return out;
}

/**
 * Frames for a b-roll clip's strip (mk libraries --frames): one every `step` seconds from 0 (at least 1 s apart,
 * at most `max` frames), tiled `cols` across, so the framing can be read over the whole shot, not only its start.
 */
export function stripPlan(duration: number, max = 8, cols = 4): { step: number; times: number[]; cols: number; rows: number } {
  const d = Math.max(0, duration);
  const step = Math.max(1, Math.ceil(d / max));
  const times: number[] = [];
  for (let t = 0; t < d - 0.05 && times.length < max; t += step) times.push(t);
  if (!times.length) times.push(0);
  const c = Math.min(cols, times.length);
  return { step, times, cols: c, rows: Math.ceil(times.length / c) };
}

/** The ffmpeg filter for a strip: one frame every `step` s, scaled, with a grid of tenths, tiled. */
export function stripFilter(p: { step: number; cols: number; rows: number }, width = 360): string {
  return `select='isnan(prev_selected_t)+gte(t-prev_selected_t\\,${p.step - 0.001})',scale=${width}:-2,` +
    `drawgrid=w=iw/10:h=ih/10:t=1:c=white@0.3,tile=${p.cols}x${p.rows}:padding=4`;
}

const PER_SHORT = ["rounds", "user_fixes", "stills_ok", "series"] as const;
/** Lists that two runs may each add to: merged as a union, so one run never drops the other's entries. */
const ADDED = ["forced"] as const;

/**
 * The state to write: for the per-short records, an entry this process did not change keeps what is on disk now,
 * so a long run never wipes out an approval or a series another command recorded while it ran. Pure: tested.
 */
export function mergeState<S extends object>(mem: S, start: S | undefined, disk: S | null): S {
  if (!start || !disk) return mem;
  const out = { ...mem } as S & Record<string, unknown>;
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  for (const k of PER_SHORT) {
    const get = (o: object, key: string) => ((o as Record<string, unknown>)[key] || {}) as Record<string, unknown>;
    const m = get(mem, k), s0 = get(start, k), d = get(disk, k);
    const merged: Record<string, unknown> = { ...d };
    for (const id of new Set([...Object.keys(m), ...Object.keys(s0)])) {
      if (!same(m[id], s0[id])) {
        if (m[id] === undefined) delete merged[id];
        else merged[id] = m[id];
      }
    }
    (out as Record<string, unknown>)[k] = merged;
  }
  for (const k of ADDED) {
    const all = [...(((disk as Record<string, unknown>)[k] as unknown[]) || []), ...(((mem as Record<string, unknown>)[k] as unknown[]) || [])];
    const seen = new Set<string>();
    (out as Record<string, unknown>)[k] = all.filter((x) => { const j = JSON.stringify(x); return seen.has(j) ? false : (seen.add(j), true); });
  }
  return out;
}

/**
 * Whether `final` may render a short's newest draft (version `draft`) without --force, and why not: a passing
 * fresh review of that version (or a later one), or a user-approved fix (draft --user-fix) of that version whose
 * checks ran and pass. Pure: tested.
 */
export function finalGate(o: {
  draft: number; review: { verdict: string; version: number } | null; userFix: string | null; checks: { pass: boolean } | null;
}): { ok: boolean; by: "review" | "user-fix" | null; why: string } {
  if (!o.draft) return { ok: false, by: null, why: "no draft yet (run draft)" };
  if (o.review && o.review.verdict === "pass" && o.review.version >= o.draft) return { ok: true, by: "review", why: `the fresh review of v${o.review.version} passed` };
  if (o.userFix !== null) {
    if (!o.checks) return { ok: false, by: null, why: `v${o.draft} is a user-approved fix ("${o.userFix}") but its checks never finished (run mk check SH --ids <id>)` };
    if (!o.checks.pass) return { ok: false, by: null, why: `v${o.draft} is a user-approved fix ("${o.userFix}") but its checks fail: fix them and draft again with --user-fix` };
    return { ok: true, by: "user-fix", why: `v${o.draft} is the user's fix ("${o.userFix}") and its checks pass` };
  }
  const rv = !o.review ? "no fresh review yet" : o.review.verdict !== "pass" ? `the fresh review of v${o.review.version} says ${o.review.verdict || "nothing"}` : `the passing review is of v${o.review.version}, older than the newest draft`;
  return { ok: false, by: null, why: `v${o.draft}: ${rv}, and it is not a user-approved fix (draft --ids <id> --user-fix "<the user's note>" records one)` };
}
