import { Database } from "bun:sqlite";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { z } from "zod";
import { StateFileError, lockState, readState, writeState } from "../src/state-file.js";
import { Tracker } from "../src/tracker.js";

const ROOT = resolve(import.meta.dir, "..");
let dir: string;
let data: string;
const Shape = z.object({ n: z.number() });

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "state-safety-"));
  data = join(dir, "data");
  mkdirSync(data);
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

describe("state files", () => {
  test("only a missing file is empty; truncated JSON and a wrong shape throw", () => {
    const path = join(data, "x.json");
    expect(readState(path, Shape, { n: 0 })).toEqual({ n: 0 });
    for (const bad of ['{"n": 1', "", '{"n": "one"}', "[]"]) {
      writeFileSync(path, bad);
      expect(() => readState(path, Shape, { n: 0 })).toThrow(StateFileError);
      expect(readFileSync(path, "utf-8")).toBe(bad);
    }
  });

  test("a write replaces the file whole, keeps its mode and leaves no temp file", () => {
    const path = join(data, "x.json");
    writeFileSync(path, "{}", { mode: 0o640 });
    const mode = statSync(path).mode;
    writeState(path, { n: 2 });
    expect(readState(path, Shape, { n: 0 })).toEqual({ n: 2 });
    expect(statSync(path).mode).toBe(mode);
    expect(readdirSync(data)).toEqual(["x.json"]);
  });

  test("a lock excludes a second holder until released, and a stale one is taken over", () => {
    const path = join(data, "x.json");
    const release = lockState(path);
    const contender = Bun.spawnSync([process.execPath, "-e", `import { lockState } from ${JSON.stringify(join(ROOT, "src/state-file.ts"))}; lockState(${JSON.stringify(path)})();`], { stderr: "pipe" });
    expect(contender.exitCode).not.toBe(0);
    expect(contender.stderr.toString()).toContain("locked by another process");
    release();
    expect(existsSync(`${path}.lock`)).toBe(false);

    writeFileSync(`${path}.lock`, "");
    const old = new Date(Date.now() - 60_000);
    utimesSync(`${path}.lock`, old, old);
    lockState(path)();
    expect(existsSync(`${path}.lock`)).toBe(false);
  }, 15_000);
});

describe("CLIs refuse to overwrite an unusable state file", () => {
  const corrupt = '{"seen": {"https://example.com/job": {"title": "Kept"';
  const cases: Array<[string, string, string[]]> = [
    ["seen-jobs.json", "scripts/pipeline/cli.ts", ["scrape", "--query", "x", "--portals", "drushim"]],
    ["seen-jobs.json", "scripts/jobs/alerts.ts", ["mark-all", "--status", "skipped"]],
    ["reasoning.json", "scripts/profile/reason.ts", ["log", "--type", "general", "--finding", "f", "--confidence", "low"]],
    ["reasoning.json", "scripts/profile/feedback.ts", ["suggest", "--apply"]],
    ["outcomes.json", "scripts/profile/reason.ts", ["analyze"]],
    ["outcomes.json", "scripts/profile/outcome.ts", ["bulk", "--from", "rows.csv"]],
  ];
  for (const [file, script, args] of cases) {
    test(`${script} ${args[0]} with a corrupt ${file}`, async () => {
      const path = join(data, file);
      writeFileSync(path, corrupt);
      const csv = join(dir, "rows.csv");
      writeFileSync(csv, "id,company,role,channel,status,date\napp_20260901_x,X,R,web,applied,2026-09-01\n");
      const { code, stderr } = await run(script, args.map((a) => (a === "rows.csv" ? csv : a)));
      expect(code).toBe(1);
      expect(stderr).toContain('"code":"BAD_STATE"');
      expect(readFileSync(path, "utf-8")).toBe(corrupt);
      expect(existsSync(`${path}.lock`)).toBe(false);
    });
  }

  test("a scrape in which every portal failed leaves the record alone", async () => {
    const path = join(data, "seen-jobs.json");
    writeFileSync(path, '{"seen":{}}');
    const dead = "http://127.0.0.1:9";
    const { code } = await run("scripts/pipeline/cli.ts", ["scrape", "--query", "x", "--portals", "drushim"], { HTTPS_PROXY: dead, https_proxy: dead, HTTP_PROXY: dead, http_proxy: dead });
    expect(code).toBe(1);
    expect(readFileSync(path, "utf-8")).toBe('{"seen":{}}');
  }, 70_000);
});

describe("data-backup", () => {
  async function restoredCompanies(): Promise<string[]> {
    const { code, stdout } = await run("scripts/jobsearch.ts", ["data-backup", "--yes"]);
    expect(code).toBe(0);
    const { archive, items } = JSON.parse(stdout).data;
    expect(items).toContain("data/tracker.db");
    expect(readdirSync(join(dir, "backups"))).toHaveLength(1); // the staging copy is gone
    const target = mkdtempSync(join(tmpdir(), "restore-"));
    try {
      expect(Bun.spawnSync(["tar", "-xzf", archive, "-C", target]).exitCode).toBe(0);
      const db = new Database(join(target, "data", "tracker.db"), { readonly: true });
      try {
        return (db.query("SELECT company FROM applications").all() as Array<{ company: string }>).map((r) => r.company);
      } finally {
        db.close();
      }
    } finally {
      rmSync(target, { recursive: true, force: true });
    }
  }
  const row = { id: "app_20260901_example-labs", date: "2026-09-01", company: "Example Labs", role: "Engineer", status: "applied" as const };

  test("restores rows that are still only in the WAL of an open tracker", async () => {
    const tracker = new Tracker(join(data, "tracker.db"));
    try {
      tracker.insert(row);
      expect(statSync(join(data, "tracker.db-wal")).size).toBeGreaterThan(0);
      expect(await restoredCompanies()).toEqual(["Example Labs"]);
    } finally {
      tracker.close();
    }
  });

  test("restores a WAL left behind by a killed process", async () => {
    const script = `import { Tracker } from ${JSON.stringify(join(ROOT, "src/tracker.ts"))};
      new Tracker(${JSON.stringify(join(data, "tracker.db"))}).insert(${JSON.stringify(row)}); process.kill(process.pid, "SIGKILL");`;
    Bun.spawnSync([process.execPath, "-e", script]);
    expect(existsSync(join(data, "tracker.db-wal"))).toBe(true);
    expect(await restoredCompanies()).toEqual(["Example Labs"]);
  });
});

test("personal state files are git-ignored", () => {
  for (const file of ["data/outcomes.json", "data/reasoning.json", "data/seen-jobs.json", "data/seen-jobs.json.lock", "data/profile.json", "data/tracker.db"]) {
    expect(Bun.spawnSync(["git", "check-ignore", "-q", file], { cwd: ROOT }).exitCode, file).toBe(0);
  }
});
