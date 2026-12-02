/**
 * The background draft lock: one `draft --background` run per maker folder (MK) at a time.
 *
 * MK/draft-run.pid holds the owner as JSON: {pid, started, token, at}. A run claims it before it touches the log or
 * starts a child, hands it to the child it starts (same token, the child's pid), and only the holder of that token
 * removes it. Every read-check-write happens under a short mutex (the MK/draft-run.claim folder, made atomically),
 * so two runs started at the same moment cannot both pass the check, and a stale owner is taken over only once.
 * While an owner is live, `start`, `cut`, `joins`, `apply`, `stills` and a foreground `draft` stop (cli.ts,
 * refuseWhileDrafting). Without a process start time to compare (Windows), a lock ends after 6 h.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { LockOwner, processStart, staleLock } from "./studio";

export type DraftOwner = LockOwner & { token: string };

export const draftPidFile = (mk: string) => path.join(mk, "draft-run.pid");
const claimDir = (mk: string) => path.join(mk, "draft-run.claim");

/** The mutex is held for a few milliseconds; one older than this was left by a crash and is removed. */
const CLAIM_STALE_MS = 30_000;

function withClaim<T>(mk: string, fn: () => T): T {
  const dir = claimDir(mk);
  const until = Date.now() + 10_000;
  for (;;) {
    try {
      fs.mkdirSync(dir);
      break;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
      try {
        if (Date.now() - fs.statSync(dir).mtimeMs > CLAIM_STALE_MS) fs.rmSync(dir, { recursive: true, force: true });
      } catch {
        /* gone already */
      }
      if (Date.now() > until) throw new Error(`could not get ${dir}: if no mk command is running, remove it`);
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20);
    }
  }
  try {
    return fn();
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/** Write the owner in one step (a temp file renamed over it), so a reader never sees half a file. */
function writeOwner(mk: string, owner: DraftOwner) {
  const tmp = `${draftPidFile(mk)}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(owner));
  fs.renameSync(tmp, draftPidFile(mk));
}

/** The recorded owner, or null (no file, or not readable). An old plain-pid file reads as an owner with no token. */
export function readDraftOwner(mk: string): DraftOwner | null {
  try {
    const raw = fs.readFileSync(draftPidFile(mk), "utf8").trim();
    if (!raw) return null;
    return raw.startsWith("{") ? JSON.parse(raw) : { pid: Number(raw), token: "" };
  } catch {
    return null;
  }
}

/**
 * The live owner, or null: an owner whose process is gone or reused no longer holds the lock. An owner with a
 * token is released only by itself (or by its process ending), never by what a log says: a log read a moment
 * earlier can be the previous run's, ending "draft run finished", while a new run already holds the lock. Only an
 * old plain-pid file (no token) is also freed by a finished log.
 */
export function liveDraftOwner(mk: string, log = "", isAlive?: (pid: number) => boolean): DraftOwner | null {
  const o = readDraftOwner(mk);
  if (!o || !Number.isFinite(o.pid) || o.pid <= 0) return null;
  if (!o.token && /draft run finished[^\n]*\s*$/.test(log)) return null;
  // No age limit while the process start time is known: a long background run is still the owner while its
  // process lives. Without one (Windows has none to read, or an old file) a reused pid could hold the lock forever,
  // so the lock then ends after LOCK_MAX_AGE_MS.
  if (staleLock({ pid: o.pid, started: o.started, at: o.started ? undefined : o.at }, Date.now(), isAlive)) return null;
  return o;
}

/**
 * Claim the lock for this process. Returns the new owner, or the live owner that holds it (`held`). A stale owner
 * is replaced. The check and the write happen under the mutex.
 */
export function claimDraftRun(mk: string, log = ""): { owner: DraftOwner; held: boolean } {
  return withClaim(mk, () => {
    const cur = liveDraftOwner(mk, log);
    if (cur) return { owner: cur, held: true };
    const owner: DraftOwner = { pid: process.pid, started: processStart(process.pid), token: crypto.randomUUID(), at: Date.now() };
    writeOwner(mk, owner);
    return { owner, held: false };
  });
}

/** Hand the lock to the child that does the work (same token). False when the token no longer holds it. */
export function handDraftRun(mk: string, token: string, pid: number): boolean {
  return withClaim(mk, () => {
    const cur = readDraftOwner(mk);
    if (!cur || cur.token !== token) return false;
    writeOwner(mk, { pid, started: processStart(pid), token, at: Date.now() });
    return true;
  });
}

/**
 * True only in the background draft this lock was handed to: MK_DRAFT_RUN set and its token the one in the lock.
 * The environment alone never skips a gate.
 */
export function isDraftChild(mk: string): boolean {
  const token = process.env.MK_DRAFT_TOKEN;
  return Boolean(process.env.MK_DRAFT_RUN && token && readDraftOwner(mk)?.token === token);
}

/** Release the lock: only its holder (the same token) removes it. True when it was removed. */
export function releaseDraftRun(mk: string, token: string | undefined): boolean {
  if (!token) return false;
  return withClaim(mk, () => {
    const cur = readDraftOwner(mk);
    if (!cur || cur.token !== token) return false;
    fs.rmSync(draftPidFile(mk), { force: true });
    return true;
  });
}
