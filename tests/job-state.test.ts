import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Tracker } from "../src/tracker.js";

const ROOT = resolve(import.meta.dir, "..");
let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "job-state-"));
  mkdirSync(join(dir, "data"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

async function run(script: string, args: string[], env: Record<string, string> = {}) {
  const proc = Bun.spawn([process.execPath, join(ROOT, script), ...args], {
    stdout: "pipe", stderr: "pipe",
    env: { ...process.env, JOB_SEARCH_HOME: dir, TRACKER_DB: "", ...env } as Record<string, string>,
  });
  const [stdout, stderr] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text()]);
  return { code: await proc.exited, stdout, stderr };
}
const alerts = (...args: string[]) => run("scripts/jobs/alerts.ts", args);
const seen = () => JSON.parse(readFileSync(join(dir, "data", "seen-jobs.json"), "utf-8")).seen;

describe("alerts: the CLI /scrape and /rank record jobs with", () => {
  test("add records a job once, then rank and list read it back", async () => {
    const add = ["add", "https://Example.com/jobs/1?utm_source=x", "--title", "Engineer", "--company", "Acme", "--market", "il", "--fit", "high"];
    expect(JSON.parse((await alerts(...add)).stdout)).toEqual({ added: true, url: "https://example.com/jobs/1", status: "new" });
    expect(JSON.parse((await alerts(...add)).stdout).added).toBe(false);

    const ranked = await alerts("mark", "https://example.com/jobs/1", "--status", "ranked", "--score", "78", "--verdict", "Strong Fit");
    expect(ranked.code).toBe(0);
    expect(seen()["https://example.com/jobs/1"]).toMatchObject({ status: "ranked", rank_score: 78, rank_verdict: "Strong Fit", fit: "high", market: "il" });
    expect(JSON.parse((await alerts("list")).stdout).pending).toBe(0);
    const all = JSON.parse((await alerts("list", "--all")).stdout);
    expect(all.alerts[0]).toMatchObject({ company: "Acme", rank_score: 78 });
  });

  test("bad input is refused and writes nothing", async () => {
    for (const args of [
      ["add", "not-a-url", "--title", "T", "--company", "C"],
      ["add", "ftp://example.com/1", "--title", "T", "--company", "C"],
      ["add", "https://example.com/1", "--title", "T"],
      ["add", "https://example.com/1", "--title", "T", "--company", "C", "--market", "mars"],
    ]) expect((await alerts(...args)).code).toBe(1);
    expect(readdirSync(join(dir, "data"))).toEqual([]);
    await alerts("add", "https://example.com/1", "--title", "T", "--company", "C");
    for (const flags of [["--status", "ranked", "--score", "101"], ["--status", "expired", "--score", "5"], ["--status", "ranked", "--verdict", "x"]]) {
      expect((await alerts("mark", "https://example.com/1", ...flags)).code).toBe(1);
    }
    expect(seen()["https://example.com/1"].status).toBe("new");
  });
});

test("scrape records a posting that is already in the tracker, but does not offer it as new", async () => {
  // A code root whose bundled portal prints fixed cards, so no network is involved.
  const code = join(dir, "code");
  mkdirSync(join(code, "dist", "portals"), { recursive: true });
  const cards = [
    { title: "Cloud Engineer", company: "ACME", location: "Tel Aviv", url: "https://example.com/tracked" },
    { title: "Architect", company: "Acme", location: "Tel Aviv", url: "https://example.com/new" },
  ];
  writeFileSync(join(code, "dist", "portals", "drushim.js"), `console.log(${JSON.stringify(JSON.stringify({ results: cards }))})`);
  const tracker = new Tracker(join(dir, "data", "tracker.db"));
  tracker.insert({ date: "2026-09-01", company: "Acme", role: "Cloud  Engineer", status: "applied" });
  tracker.close();

  const { code: exit, stdout } = await run("scripts/pipeline/cli.ts", ["scrape", "--query", "x", "--portals", "drushim"], { JOB_SEARCH_PLUGIN_ROOT: code });
  expect(exit).toBe(0);
  expect(stdout).toContain('"added": 1');
  expect(seen()["https://example.com/tracked"].status).toBe("evaluated");
  expect(seen()["https://example.com/new"].status).toBe("new");
});

test("a portal that returns nothing, or nothing readable, is never plain success", async () => {
  const code = join(dir, "code-empty");
  mkdirSync(join(code, "dist", "portals"), { recursive: true });
  const portal = (name: string, results: unknown[]) => writeFileSync(join(code, "dist", "portals", `${name}.js`), `console.log(${JSON.stringify(JSON.stringify({ results }))})`);
  portal("drushim", []);
  portal("alljobs", [{ heading: "Engineer", href: "/job/1" }]);
  portal("wwr", [{ title: "Engineer", company: "Acme", url: "https://example.com/wwr" }]);
  // Step lines come first; the summary is the last, pretty-printed object.
  const scrape = async () => {
    const { stdout } = await run("scripts/pipeline/cli.ts", ["scrape", "--query", "x", "--portals", "drushim,alljobs,wwr"], { JOB_SEARCH_PLUGIN_ROOT: code });
    return JSON.parse(stdout.slice(stdout.lastIndexOf("\n{\n")));
  };

  const first = await scrape();
  expect(first.empty).toEqual(["drushim"]);
  expect(first.portals.drushim.warning).toContain("has not returned any job yet");
  expect(first.errored).toEqual(["alljobs"]);
  expect(first.portals.alljobs.error).toContain("returned 1 jobs but none had a readable title and URL");
  expect(first.portals.wwr).toEqual({ found: 1, added: 1 });

  // Known jobs are still "found": a repeat search must not look like a broken portal.
  portal("alljobs", []);
  const second = await scrape();
  expect(second.portals.wwr).toEqual({ found: 1, added: 0 });
  portal("wwr", []);
  expect((await scrape()).portals.wwr.warning).toMatch(/last returned jobs on \d{4}-\d\d-\d\d/);
});

test("tracker-status appends dated notes, also without a status change; tracker-list --verbose shows them", async () => {
  const js = (...args: string[]) => run("scripts/jobsearch.ts", args);
  const added = JSON.parse((await js("tracker-add", "--company", "Acme", "--role", "Engineer", "--notes", "first", "--yes")).stdout);
  const id = added.data.created.id;
  await js("tracker-status", "--id", id, "--status", "interviewing", "--note", "phone screen", "--yes");
  await js("tracker-status", "--id", id, "--status", "interviewing", "--note", "case next week", "--yes");
  const [row] = JSON.parse((await js("tracker-list", "--verbose")).stdout).data.applications;
  expect(row.status).toBe("interviewing");
  expect(row.notes).toMatch(/^first\n\d{4}-\d\d-\d\d: phone screen\n\d{4}-\d\d-\d\d: case next week$/);
});

test("no plugin doc points at the retired CSV tracker or seen_jobs.json", () => {
  const offenders: string[] = [];
  const walk = (path: string) => {
    for (const entry of readdirSync(path)) {
      const full = join(path, entry);
      if (statSync(full).isDirectory()) walk(full);
      else if (entry.endsWith(".md") && /job_search_tracker|seen_jobs/.test(readFileSync(full, "utf-8"))) offenders.push(full);
    }
  };
  for (const part of ["skills", "commands", "agents"]) walk(join(ROOT, "job-search", part));
  expect(offenders).toEqual([]);
});
