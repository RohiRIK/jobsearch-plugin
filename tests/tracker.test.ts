import { describe, expect, test, beforeEach, afterEach } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { APPLICATION_ID } from "../src/schemas.js";
import { Tracker } from "../src/tracker.js";

let dir: string;
let tracker: Tracker;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "tracker-test-"));
  tracker = new Tracker(join(dir, "test.db"));
});

afterEach(() => {
  tracker.close();
  rmSync(dir, { recursive: true, force: true });
});

describe("Tracker CRUD", () => {
  test("insert and get", () => {
    const app = tracker.insert({ id: "app_20260710_acme", date: "2026-07-10", company: "Acme", role: "Engineer", status: "planning" });
    expect(app.company).toBe("Acme");
    expect(tracker.get("app_20260710_acme")?.role).toBe("Engineer");
  });

  test("update status", () => {
    tracker.insert({ id: "app_20260710_acme", date: "2026-07-10", company: "Acme", role: "Engineer", status: "planning" });
    const updated = tracker.update("app_20260710_acme", { status: "applied" });
    expect(updated?.status).toBe("applied");
  });

  test("list filters by status", () => {
    tracker.insert({ id: "app_20260710_a", date: "2026-07-10", company: "A", role: "R", status: "applied" });
    tracker.insert({ id: "app_20260710_b", date: "2026-07-10", company: "B", role: "R", status: "planning" });
    expect(tracker.list({ status: "applied" })).toHaveLength(1);
    expect(tracker.list()).toHaveLength(2);
  });

  test("delete removes row", () => {
    tracker.insert({ id: "app_20260710_a", date: "2026-07-10", company: "A", role: "R", status: "planning" });
    expect(tracker.delete("app_20260710_a")).toBe(true);
    expect(tracker.get("app_20260710_a")).toBeNull();
  });
});

describe("document versions", () => {
  test("add and list", () => {
    const v = tracker.addDocumentVersion({ file_path: "cv/Acme_CV.pdf", template_used: "banking", company: "Acme" });
    expect(v.id).toBeGreaterThan(0);
    expect(tracker.listDocumentVersions({ template: "banking" })).toHaveLength(1);
    expect(tracker.listDocumentVersions({ template: "modern" })).toHaveLength(0);
  });

  test("outcome filter joins applications", () => {
    tracker.insert({ id: "app_20260710_acme", date: "2026-07-10", company: "Acme", role: "R", status: "rejected" });
    tracker.addDocumentVersion({ file_path: "a.pdf", template_used: "banking", application_id: "app_20260710_acme" });
    tracker.addDocumentVersion({ file_path: "b.pdf", template_used: "banking" });
    const rejected = tracker.listDocumentVersions({ outcome: "rejected" });
    expect(rejected).toHaveLength(1);
    expect(rejected[0].application_status).toBe("rejected");
  });

  test("another role at the same company on the same day gets its own id", () => {
    const base = { date: "2026-07-10", company: "Acme", status: "planning" as const };
    const first = tracker.add({ ...base, role: "Engineer" });
    const second = tracker.add({ ...base, role: "Architect" });
    const third = tracker.add({ ...base, role: "Analyst" });
    expect([first.created, second.created, third.created]).toEqual([true, true, true]);
    expect(second.application.id).toBe(`${first.application.id}-2`);
    expect(third.application.id).toBe(`${first.application.id}-3`);
    expect(tracker.list().map((a) => a.role).sort()).toEqual(["Analyst", "Architect", "Engineer"]);
  });

  test("the same role again is reported as existing, not created", () => {
    const row = { date: "2026-07-10", company: "Acme", role: "Engineer", status: "planning" as const };
    const first = tracker.add(row);
    expect(tracker.add({ ...row, role: "ENGINEER " })).toEqual({ application: first.application, created: false });
    const posted = { ...row, company: "Other", source: "https://example.com/1" };
    const original = tracker.add(posted);
    expect(tracker.add({ ...posted, date: "2026-07-20" })).toEqual({ application: original.application, created: false });
    expect(tracker.list()).toHaveLength(2);
  });

  test("an explicit id that belongs to another application is refused", () => {
    tracker.insert({ id: "app_20260710_acme", date: "2026-07-10", company: "Acme", role: "Engineer", status: "planning" });
    expect(() => tracker.insert({ id: "app_20260710_acme", date: "2026-07-10", company: "Acme", role: "Chef", status: "planning" })).toThrow("already belongs");
  });

  test("company names without Latin letters get valid, distinct ids and can be listed", () => {
    const names = ["חברת החשמל", "אלביט", "株式会社", "Ångström", "!!!"];
    const ids = names.map((company) => tracker.insert({ date: "2026-07-10", company, role: "R", status: "planning" }).id);
    for (const id of ids) expect(id).toMatch(APPLICATION_ID);
    expect(new Set(ids).size).toBe(names.length);
    expect(ids[1]).toEndWith("_albyt");
    expect(ids[3]).toEndWith("_angstrom");
    expect(tracker.list()).toHaveLength(names.length);
  });

  test("opening a tracker repairs ids written with an empty company slug", () => {
    const path = join(mkdtempSync(join(tmpdir(), "tracker-repair-")), "tracker.db");
    const old = new Tracker(path);
    old.database.exec(`INSERT INTO applications (id, date, company, role, status, created_at, updated_at) VALUES ('app_20260710_', '2026-07-10', 'אלביט', 'R', 'applied', '2026-07-10T00:00:00.000Z', '2026-07-10T00:00:00.000Z')`);
    old.addDocumentVersion({ file_path: "cv.pdf", application_id: "app_20260710_" });
    expect(() => old.list()).toThrow();
    old.close();
    const repaired = new Tracker(path);
    expect(repaired.list().map((a) => a.id)).toEqual(["app_20260710_albyt"]);
    expect(repaired.listDocumentVersions()[0].application_status).toBe("applied");
    repaired.close();
    rmSync(join(path, ".."), { recursive: true });
  });
});
