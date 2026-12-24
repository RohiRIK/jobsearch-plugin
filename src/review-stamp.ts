/**
 * Ties a rendered document to the draft that passed review.
 *
 * The gate checked the PDF and never saw the draft, so a source edited after
 * review (one invented line is enough) still came out submission-ready.
 * `render` now puts a hash of the source on its first line, with whether the
 * rubric critic passed that draft; `jobsearch approve` adds the date the
 * candidate approved it. The gate reads all three. This catches edits and
 * skipped steps, not attackers: whoever changes the file can recompute the hash.
 */
import { createHash } from "node:crypto";

const PREFIX = "// jobsearch-review v1 ";
const LINE = /^\/\/ jobsearch-review v1 source=([a-f0-9]{64}) draft=([a-f0-9]{64}) critic=(passed|not-run)(?: approved=(\d{4}-\d{2}-\d{2}))?$/;

export interface ReviewRecord {
  /** The digest the critic also echoes (critique.draftDigest). */
  draft: string;
  critic: "passed" | "not-run";
  /** When the candidate approved this exact text. */
  approved?: string;
}

export type ReviewStamp = { status: "none" } | { status: "edited" } | ({ status: "valid" } & ReviewRecord);

/** Line endings are not content: an editor or Git may change them. */
const hash = (body: string) => createHash("sha256").update(body.replace(/\r\n/g, "\n")).digest("hex");

function split(source: string): { line: string | null; body: string } {
  if (!source.startsWith(PREFIX)) return { line: null, body: source };
  const end = source.indexOf("\n");
  return end < 0 ? { line: source, body: "" } : { line: source.slice(0, end).trimEnd(), body: source.slice(end + 1) };
}

export function stampSource(source: string, record: ReviewRecord): string {
  const { body } = split(source);
  return `${PREFIX}source=${hash(body)} draft=${record.draft} critic=${record.critic}${record.approved ? ` approved=${record.approved}` : ""}\n${body}`;
}

export function readStamp(source: string): ReviewStamp {
  const { line, body } = split(source);
  if (line === null) return { status: "none" };
  const match = LINE.exec(line);
  // A damaged stamp line is an edit too, not a document that never had one.
  if (!match || match[1] !== hash(body)) return { status: "edited" };
  return { status: "valid", draft: match[2]!, critic: match[3] as ReviewRecord["critic"], ...(match[4] ? { approved: match[4] } : {}) };
}
