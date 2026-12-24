import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { isSubmissionReady, type DocReport } from "../scripts/reevaluate.js";
import { buildApplicationBrief, reviewApplicationDraft } from "../src/application-draft.js";
import { renderClaimSheet } from "../src/claim-sheet.js";
import { criticCriteria } from "../src/critique.js";
import { readStamp, stampSource } from "../src/review-stamp.js";
import { applicationPosting, applicationProfile, validApplicationDraftV2 } from "./fixtures/application.js";

const RECORD = { draft: "a".repeat(64), critic: "passed" } as const;

describe("review stamp", () => {
  const source = '#import "x"\n#show: cv-body(name: "Alex")\n';
  test("is valid until anything in the source changes", () => {
    const stamped = stampSource(source, RECORD);
    expect(readStamp(stamped)).toEqual({ status: "valid", ...RECORD });
    expect(readStamp(stampSource(source, { ...RECORD, approved: "2026-12-22" }))).toEqual({ status: "valid", ...RECORD, approved: "2026-12-22" });
    expect(readStamp(stamped.replace(/\n/g, "\r\n")).status).toBe("valid");
    expect(readStamp(stamped.replace("Alex", "Alec")).status).toBe("edited");
    expect(readStamp(`${stamped}// note\n`).status).toBe("edited");
  });
  test("a damaged stamp counts as an edit, a missing one as never reviewed", () => {
    const stamped = stampSource(source, RECORD);
    expect(readStamp(stamped.replace("source=", "source=0")).status).toBe("edited");
    expect(readStamp(stamped.slice(0, 40)).status).toBe("edited");
    expect(readStamp(source).status).toBe("none");
  });
  test("stamping again replaces the old stamp", () => {
    expect(stampSource(stampSource(source, RECORD), { draft: "b".repeat(64), critic: "not-run" }).match(/jobsearch-review/g)).toHaveLength(1);
  });
});

test("only reviewed, critic-passed and approved documents are submission-ready", () => {
  const doc = (review: boolean | null | undefined, pass = true, open?: string): DocReport => ({
    file: "x", docType: "cv", pass,
    gates: review === undefined ? [] : [{ gate: "review", pass: review, detail: "" }, ...["critic", "approval"].map((gate) => ({ gate, pass: gate === open ? null : true, detail: "" }))],
  });
  expect(isSubmissionReady([doc(true), doc(true)], false)).toBe(true);
  expect(isSubmissionReady([doc(true)], true)).toBe(false);
  for (const other of [doc(null), doc(undefined), doc(false, false), doc(true, false), doc(true, true, "critic"), doc(true, true, "approval")]) expect(isSubmissionReady([doc(true), other], false)).toBe(false);
  expect(isSubmissionReady([], false)).toBe(false);
});

describe("render and gate", () => {
  const ROOT = resolve(import.meta.dir, "..");
  let dir: string;
  const js = async (...args: string[]) => {
    const proc = Bun.spawn([process.execPath, join(ROOT, "scripts/jobsearch.ts"), ...args], { stdout: "pipe", stderr: "ignore", env: { ...process.env, JOB_SEARCH_HOME: dir, TRACKER_DB: "" } });
    return JSON.parse(await new Response(proc.stdout).text()).data;
  };
  const review = async () => {
    const data = await js("gate", "--company", "Acme", "--role", "Platform Engineer", "--type", "cv", "--allow-missing-ats", "--verbose");
    return data.documents[0].gates.find((gate: { gate: string }) => gate.gate === "review").pass;
  };
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "stamp-"));
    mkdirSync(join(dir, "data"));
    writeFileSync(join(dir, "data", "profile.json"), JSON.stringify(applicationProfile));
    writeFileSync(join(dir, "job.txt"), applicationPosting);
    writeFileSync(join(dir, "draft.json"), JSON.stringify(validApplicationDraftV2()));
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  test("one line added by hand after review fails the gate; rendering again repairs it", async () => {
    const render = () => js("render", "--draft", join(dir, "draft.json"), "--job", join(dir, "job.txt"), "--layout", "modern", "--force", "--yes");
    const cv = join(dir, (await render()).files.cv);
    expect(await review()).toBe(true);
    const source = readFileSync(cv, "utf-8");
    writeFileSync(cv, source.replace("Automated cloud environment delivery", "Won a patent for cloud environment delivery"));
    expect(readFileSync(cv, "utf-8")).not.toBe(source);
    expect(await review()).toBe(false);
    await render();
    expect(await review()).toBe(true);
    writeFileSync(cv, source.slice(source.indexOf("\n") + 1));
    expect(await review()).toBeNull();
  }, 60_000);

  test("ready needs the critic, then the candidate's approval; a new render starts over", async () => {
    const files = ["--draft", join(dir, "draft.json"), "--job", join(dir, "job.txt")];
    const target = ["--company", "Acme", "--role", "Platform Engineer"];
    const render = (...extra: string[]) => js("render", ...files, "--layout", "modern", "--force", "--yes", ...extra);
    const open = async () => {
      const data = await js("gate", ...target, "--type", "cv", "--allow-missing-ats", "--verbose");
      return data.documents[0].gates.filter((gate: { gate: string; pass: unknown }) => ["review", "critic", "approval"].includes(gate.gate) && gate.pass !== true).map((gate: { gate: string }) => gate.gate);
    };
    await render();
    expect(await open()).toEqual(["critic", "approval"]);
    expect(await js("approve", ...target, "--yes")).toBeUndefined(); // no critique, nothing to approve yet

    const { critique } = await js("review", ...files);
    writeFileSync(join(dir, "critique.json"), JSON.stringify({
      version: 1, draftDigest: critique.draftDigest,
      sections: critique.sections.map(({ section }: { section: Parameters<typeof criticCriteria>[0] }) => ({ section, scores: Object.fromEntries(criticCriteria(section).map((item) => [item.id, 5])), failingPatterns: [], rewriteHint: "" })),
    }));
    const withCritic = () => render("--critique", join(dir, "critique.json"));
    const written = (await withCritic()).files;
    expect(await open()).toEqual(["approval"]);
    expect(readFileSync(join(dir, written.claims), "utf-8")).toContain("Automated cloud environment delivery");

    expect(await js("approve", ...target)).toBeUndefined(); // refused without --yes
    expect((await js("approve", ...target, "--dry-run")).claims).toBe(written.claims);
    expect(await open()).toEqual(["approval"]);
    expect((await js("approve", ...target, "--yes")).files).toEqual([written.cv, written.coverLetter]);
    expect(await open()).toEqual([]);

    const cv = join(dir, written.cv);
    writeFileSync(cv, `${readFileSync(cv, "utf-8")}\n// edited`);
    expect(await js("approve", ...target, "--yes")).toBeUndefined(); // an edited text cannot be approved
    await withCritic();
    expect(await open()).toEqual(["approval"]);
  }, 90_000);
});

test("the claim sheet shows every claim with its evidence and warnings, and treats the text as data", () => {
  const draft = validApplicationDraftV2();
  const brief = buildApplicationBrief({ profile: applicationProfile, posting: applicationPosting, company: draft.company, role: draft.role });
  draft.cv.summary = { ...draft.cv.summary, text: "Text with a [link](https://evil.example) and <b>html</b>\n# heading" };
  const review = reviewApplicationDraft(draft, brief);
  const sheet = renderClaimSheet(draft, brief, { ...review, findings: [{ severity: "warning", code: "WEAK_SUPPORT", message: "check this one", path: "cv.experience.0.bullets.0" }] });
  for (const claim of [draft.cv.headline, ...draft.cv.experience.flatMap((entry) => entry.bullets), ...draft.coverLetter.paragraphs]) expect(sheet.replaceAll("\\", "")).toContain(claim.text);
  expect(sheet).toContain("⚠ check this one");
  expect(sheet).not.toContain("[link]");
  expect(sheet).not.toContain("<b>");
  expect(sheet).not.toMatch(/^# heading/m);
});
