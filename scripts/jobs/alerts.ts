#!/usr/bin/env bun
import { parseArgs } from "node:util";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { SeenJobsFile, SeenJobEntry } from "../../src/schemas.js";
import { ingestPortalCard } from "../../src/job-ingestion.js";
import { WORKSPACE as ROOT } from "../../src/paths.js";
import { lockState, readState, stateErrorExit, writeState } from "../../src/state-file.js";

const SEEN_JOBS_PATH = join(ROOT, "data", "seen-jobs.json");

const HELP = `Job Alert Monitor — surface unreviewed scraped jobs, mark them handled.

Usage:
  alerts.ts list [options]                 Pending alerts (status=new)
  alerts.ts mark <url> --status <s>        Set one job's status
  alerts.ts mark-all --status <s>          Set all currently-new jobs' status
  alerts.ts add <url> --title <t> --company <c> [--location <l>] [--market <m>] [--fit <f>]
                                           Record a job found outside the portals

Options:
  --since <YYYY-MM-DD>  Only jobs first seen on/after this date (list)
  --fit <list>          Comma-separated fit filter: high,medium,low (list)
  --market <list>       Comma-separated market filter: il,dk,us,eu,remote (list)
  --all                 Every recorded job, not only status=new (list)
  --status <s>          Target status for mark/mark-all: evaluated, skipped, expired, ranked
  --score <0-100>       Triage score, with --status ranked (mark)
  --verdict <text>      Triage verdict, with --status ranked (mark)
  --input <path>        Seen-jobs file (default: data/seen-jobs.json)
  --format <json|text>  Output format (default: json)
  -h, --help            Show this help

Exit 0/1. New jobs come from: bun run pipeline:scrape.`;

const MARKABLE = ["evaluated", "skipped", "expired", "ranked"] as const;

function loadFile(path: string): SeenJobsFile | null {
  if (!existsSync(path)) return null;
  return readState(path, SeenJobsFile, { seen: {} });
}

export function pendingAlerts(
  file: SeenJobsFile,
  filters: { since?: string; fit?: string[]; market?: string[]; all?: boolean } = {}
): Array<SeenJobEntry & { url: string }> {
  return Object.entries(file.seen)
    .map(([url, entry]) => ({ ...entry, url }))
    .filter((e) => filters.all || e.status === "new")
    .filter((e) => !filters.since || e.first_seen >= filters.since)
    .filter((e) => !filters.fit || filters.fit.includes(e.fit))
    .filter((e) => !filters.market || filters.market.includes(e.market))
    .sort((a, b) => (a.fit === b.fit ? b.first_seen.localeCompare(a.first_seen) : a.fit.localeCompare(b.fit)));
}

export async function main(): Promise<number> {
  try {
    return await run();
  } catch (err) {
    return stateErrorExit(err);
  }
}

async function run(): Promise<number> {
  const { values, positionals } = parseArgs({
    args: Bun.argv.slice(2),
    options: {
      since: { type: "string" },
      fit: { type: "string" },
      market: { type: "string" },
      status: { type: "string" },
      all: { type: "boolean" },
      score: { type: "string" },
      verdict: { type: "string" },
      title: { type: "string" },
      company: { type: "string" },
      location: { type: "string" },
      input: { type: "string" },
      format: { type: "string" },
      help: { type: "boolean", short: "h" },
    },
    strict: false,
    allowPositionals: true,
  });

  if (values.help) {
    process.stdout.write(HELP + "\n");
    return 0;
  }

  const inputPath = typeof values.input === "string" ? resolve(process.cwd(), values.input) : SEEN_JOBS_PATH;
  const command = (positionals[0] as string) ?? "list";
  if (command === "add") return add(inputPath, positionals[1] as string | undefined, values);

  const file = loadFile(inputPath);
  if (!file) {
    process.stderr.write(JSON.stringify({ error: `no valid seen-jobs file at ${inputPath}. Run: bun run pipeline:scrape`, code: "NO_DATA" }) + "\n");
    return 1;
  }

  if (command === "list") {
    const alerts = pendingAlerts(file, {
      since: typeof values.since === "string" ? values.since : undefined,
      fit: typeof values.fit === "string" ? values.fit.split(",") : undefined,
      market: typeof values.market === "string" ? values.market.split(",") : undefined,
      all: values.all === true,
    });
    if (values.format === "text") {
      if (alerts.length === 0) {
        process.stdout.write("No pending job alerts.\n");
      } else {
        process.stdout.write(`${alerts.length} pending alerts:\n`);
        for (const a of alerts) {
          process.stdout.write(`  [${a.fit}] ${a.first_seen} ${a.title} — ${a.company} (${a.market}) ${a.url}\n`);
        }
      }
    } else {
      process.stdout.write(JSON.stringify({ pending: alerts.length, alerts }, null, 2) + "\n");
    }
    return 0;
  }

  if (command === "mark" || command === "mark-all") {
    const status = values.status as (typeof MARKABLE)[number];
    if (!MARKABLE.includes(status)) {
      process.stderr.write(JSON.stringify({ error: `--status must be one of: ${MARKABLE.join(", ")}`, code: "BAD_ARGS" }) + "\n");
      return 1;
    }

    const url = positionals[1] as string | undefined;
    if (command === "mark" && !url) {
      process.stderr.write(JSON.stringify({ error: "mark requires a job url argument", code: "BAD_ARGS" }) + "\n");
      return 1;
    }
    const score = typeof values.score === "string" ? Number(values.score) : undefined;
    const ranking = score !== undefined || values.verdict !== undefined;
    if (ranking && (status !== "ranked" || command !== "mark" || !Number.isInteger(score) || score! < 0 || score! > 100)) {
      process.stderr.write(JSON.stringify({ error: "--score <0-100> and --verdict go with: mark <url> --status ranked", code: "BAD_ARGS" }) + "\n");
      return 1;
    }
    const rank = ranking
      ? { rank_score: score, rank_verdict: typeof values.verdict === "string" ? values.verdict.slice(0, 60) : undefined, rank_date: new Date().toISOString().slice(0, 10) }
      : {};
    const release = lockState(inputPath);
    try {
      return mark(inputPath, status, command === "mark" ? url : undefined, rank);
    } finally {
      release();
    }
  }

  process.stderr.write(JSON.stringify({ error: `unknown command: ${command}. Use list, mark, mark-all, or add.`, code: "BAD_CMD" }) + "\n");
  return 1;
}

/** Re-reads under the lock: a scrape may have added jobs since the first read. No url marks every new job. */
function mark(inputPath: string, status: (typeof MARKABLE)[number], url: string | undefined, rank: Partial<SeenJobEntry>): number {
  const file = readState(inputPath, SeenJobsFile, { seen: {} });
  let urls: string[];
  if (url) {
    if (!file.seen[url]) {
      process.stderr.write(JSON.stringify({ error: `url not tracked: ${url}`, code: "NOT_FOUND" }) + "\n");
      return 1;
    }
    urls = [url];
  } else {
    urls = Object.entries(file.seen)
      .filter(([, e]) => e.status === "new")
      .map(([url]) => url);
  }

  const updated: SeenJobsFile = {
    seen: Object.fromEntries(
      Object.entries(file.seen).map(([url, entry]) => [url, urls.includes(url) ? { ...entry, status, ...rank } : entry])
    ),
  };
  writeState(inputPath, updated);
  process.stdout.write(JSON.stringify({ marked: urls.length, status }, null, 2) + "\n");
  return 0;
}

/** Same normalisation and dedup as a portal result. */
function add(inputPath: string, url: string | undefined, values: Record<string, unknown>): number {
  const text = (key: string) => (typeof values[key] === "string" ? (values[key] as string) : undefined);
  const market = SeenJobEntry.shape.market.safeParse(text("market") ?? "remote");
  const fit = SeenJobEntry.shape.fit.safeParse(text("fit") ?? "medium");
  if (!url || !URL.canParse(url) || !text("title") || !text("company") || !market.success || !fit.success) {
    process.stderr.write(JSON.stringify({ error: "add requires <url> --title --company; --market il|dk|us|eu|remote, --fit high|medium|low", code: "BAD_ARGS" }) + "\n");
    return 1;
  }
  const release = lockState(inputPath);
  try {
    const file = readState(inputPath, SeenJobsFile, { seen: {} });
    const ingested = ingestPortalCard(
      { url, title: text("title"), company: text("company"), location: text("location") },
      { portal: "manual", market: market.data, observedAt: new Date().toISOString().slice(0, 10), seen: file.seen },
    );
    if (!ingested) {
      process.stderr.write(JSON.stringify({ error: `not an http(s) job url: ${url}`, code: "BAD_ARGS" }) + "\n");
      return 1;
    }
    const key = ingested.existingUrl ?? ingested.entry.url;
    if (!ingested.duplicate) writeState(inputPath, { seen: { ...file.seen, [key]: { ...ingested.entry, fit: fit.data } } });
    process.stdout.write(JSON.stringify({ added: !ingested.duplicate, url: key, status: ingested.entry.status }, null, 2) + "\n");
    return 0;
  } finally {
    release();
  }
}

if (import.meta.main) {
  process.exit(await main());
}
