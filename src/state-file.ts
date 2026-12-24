/**
 * Reading and writing the workspace's JSON state (seen jobs, outcomes,
 * reasoning, profile).
 *
 * A file that exists but cannot be read as its schema is never treated as
 * empty: the caller would then write that "empty" state back over the user's
 * data. Reads throw instead, and writes replace the file in one rename, so an
 * interrupted write leaves the previous version in place.
 */
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { dirname } from "node:path";

export class StateFileError extends Error {
  readonly code = "BAD_STATE";
  constructor(readonly path: string, reason: string) {
    super(`${path} exists but cannot be used (${reason}). It was left untouched: repair it, or move it aside to start fresh.`);
  }
}

interface Parser<T> {
  safeParse(value: unknown): { success: true; data: T } | { success: false; error: { issues: Array<{ path: PropertyKey[]; message: string }> } };
}

/** The parsed file, or `empty` only when the file does not exist. */
export function readState<T>(path: string, schema: Parser<T>, empty: T): T {
  if (!existsSync(path)) return empty;
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(path, "utf-8"));
  } catch (err) {
    throw new StateFileError(path, err instanceof Error ? err.message : String(err));
  }
  const parsed = schema.safeParse(raw);
  if (parsed.success) return parsed.data;
  const issue = parsed.error.issues[0];
  throw new StateFileError(path, issue ? `${issue.path.map(String).join(".") || "document"}: ${issue.message}` : "unexpected shape");
}

/** Write JSON through a sibling temp file and a rename. Follows a symlink and keeps the file's mode. */
export function writeState(path: string, value: unknown): void {
  mkdirSync(dirname(path), { recursive: true });
  const target = existsSync(path) ? realpathSync(path) : path;
  const mode = existsSync(target) ? statSync(target).mode & 0o777 : 0o600;
  const temp = `${target}.${process.pid}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temp, JSON.stringify(value, null, 2) + "\n", { mode, flag: "wx" });
    renameSync(temp, target);
  } catch (err) {
    rmSync(temp, { force: true });
    throw err;
  }
}

const LOCK_WAIT_MS = 5_000;
/** Critical sections take milliseconds (no network inside); an older lock belongs to a killed process. */
const LOCK_STALE_MS = 30_000;

/**
 * Hold `<path>.lock` around a read-modify-write, so two processes cannot drop
 * each other's changes. Returns the release function; call it in `finally`.
 */
export function lockState(path: string): () => void {
  const lock = `${path}.lock`;
  mkdirSync(dirname(path), { recursive: true });
  const deadline = Date.now() + LOCK_WAIT_MS;
  for (;;) {
    try {
      closeSync(openSync(lock, "wx"));
      break;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
      const age = Date.now() - (statSync(lock, { throwIfNoEntry: false })?.mtimeMs ?? Date.now());
      if (age > LOCK_STALE_MS) rmSync(lock, { force: true });
      else if (Date.now() > deadline) throw new StateFileError(path, `locked by another process (${lock})`);
      else Bun.sleepSync(25);
    }
  }
  return () => rmSync(lock, { force: true });
}

/** Report an unusable state file as the JSON error every CLI documents; anything else keeps propagating. */
export function stateErrorExit(err: unknown): number {
  if (!(err instanceof StateFileError)) throw err;
  process.stderr.write(JSON.stringify({ error: err.message, code: err.code }) + "\n");
  return 1;
}
