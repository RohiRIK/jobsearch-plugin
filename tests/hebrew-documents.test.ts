import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { extractedHeadings } from "../scripts/verify-ats.js";
import { displayDate, displayDateRange } from "../src/document-presentation.js";
import { buildOutputPath, parseFileName, type DocConfig } from "../src/naming.js";
import { applicationProfile, validApplicationDraftV2 } from "./fixtures/application.js";

const ROOT = resolve(import.meta.dir, "..");
const config = { name: "אלכס ריברה", cvDir: "assets/cv", coverDir: "assets/cover_letters", applicationsDir: "assets/applications", sourceExt: "typ", fieldSeparator: "_", wordSeparator: "-" } as DocConfig;

describe("names in any script", () => {
  test("Hebrew companies and roles get their own readable path", () => {
    const path = (company: string, role: string) => buildOutputPath("cv", company, role, config, "2026-09-01");
    expect(path("חברת החשמל", "מהנדס ענן")).toBe("assets/applications/חברת-החשמל/2026-09-01/אלכס-ריברה_חברת-החשמל_מהנדס-ענן_CV.pdf");
    expect(path("אלביט", "מהנדס")).not.toBe(path("רפאל", "מהנדס"));
    expect(path("אלביט", "מהנדס")).not.toBe(path("אלביט", "ארכיטקט"));
    expect(parseFileName("אלכס-ריברה_חברת-החשמל_מהנדס-ענן_CV.pdf", config)).toMatchObject({ company: "חברת החשמל", role: "מהנדס ענן", docType: "cv" });
  });
  test("nothing a name contains can leave the applications folder", () => {
    for (const name of ["../../etc", "a/b", "..", "!!!", "???"]) {
      const parts = buildOutputPath("cv", name, name, config, "2026-09-01").split("/");
      expect(parts).toHaveLength(5);
      expect(parts[2]).toMatch(/^[\p{L}\p{N}-]+$/u);
    }
    expect(buildOutputPath("cv", "!!!", "R", config, "d")).not.toBe(buildOutputPath("cv", "???", "R", config, "d"));
  });
  test("English names are unchanged", () => {
    expect(buildOutputPath("cl", "Acme & Co.", "C++ Engineer", { ...config, name: "Alex Rivera" }, "2026-09-01")).toBe("assets/applications/Acme-Co/2026-09-01/Alex-Rivera_Acme-Co_C-Engineer_CL.pdf");
  });
});

test("Hebrew dates are numeric and end in היום", () => {
  expect(displayDateRange("2022-11", undefined, "he")).toBe("11/2022 – היום");
  expect(displayDateRange("2022", "Present", "he")).toBe("2022 – היום");
  expect(displayDate("2026-09-01", "he")).toBe("1.9.2026");
  expect(displayDateRange("2022-11")).toBe("Nov 2022 – Present");
});

describe("a Hebrew application, end to end", () => {
  let dir: string;
  const company = "חברת הדוגמה";
  const role = "מהנדס פלטפורמה";
  const posting = "דרוש/ה מהנדס פלטפורמה לחברת הדוגמה. דרישות: ניסיון עם Python, Terraform, Kubernetes. בניית אוטומציה מאובטחת לסביבות ענן ועבודה עם צוות אבטחת המידע.";

  async function js(...args: string[]) {
    const proc = Bun.spawn([process.execPath, join(ROOT, "scripts/jobsearch.ts"), ...args], { stdout: "pipe", stderr: "pipe", env: { ...process.env, JOB_SEARCH_HOME: dir, TRACKER_DB: "" } });
    const [stdout] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text()]);
    return { code: await proc.exited, ...JSON.parse(stdout) };
  }

  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "hebrew-"));
    mkdirSync(join(dir, "data"));
    writeFileSync(join(dir, "data", "profile.json"), JSON.stringify({ ...applicationProfile, identity: { ...applicationProfile.identity, languages: ["Hebrew", "English"] } }));
    writeFileSync(join(dir, "job.txt"), posting);
    const draft = validApplicationDraftV2();
    const bullets = draft.cv.experience[0].bullets;
    draft.company = company;
    draft.role = role;
    draft.language = "Hebrew";
    draft.cv.headline.text = "מהנדס פלטפורמה המתמקד באוטומציה מאובטחת";
    draft.cv.summary.text = "מהנדס פלטפורמה שבונה אוטומציה לסביבות ענן עם Python ו-Terraform, מתחזק כלי פריסה בשיתוף צוות האבטחה ומתמקד בשינויי תשתית אמינים וקלים לתחזוקה.";
    bullets[0].text = "אוטומציה של הקמת סביבות ענן באמצעות Python ו-Terraform.";
    bullets[1].text = "תחזוקת כלי הפריסה יחד עם צוות האבטחה.";
    if (draft.version === 2) draft.cv.skills[0].group = "אוטומציה";
    draft.coverLetter.recipient = "צוות הגיוס";
    draft.coverLetter.closing = "בברכה,";
    draft.coverLetter.paragraphs[0].text = "חברת הדוגמה מחפשת מהנדס פלטפורמה שיהפוך דרישות תשתית לאוטומציה אמינה. העבודה שלי באוטומציה של סביבות ענן עם Python ו-Terraform מתאימה ישירות לצורך הזה.";
    draft.coverLetter.paragraphs[1].text = "ב-Example Labs אני מתחזק כלי פריסה בשיתוף הדוק עם צוות האבטחה, והשילוב הזה הוא הניסיון שאביא לתפקיד.";
    draft.coverLetter.paragraphs[2].text = "הדגש של התפקיד על אוטומציה מאובטחת קרוב לדרך העבודה שלי: כלים שקל לתחזק, שינויי תשתית שאפשר לחזור עליהם ושיתוף של צוותי התפעול לאורך הדרך.";
    writeFileSync(join(dir, "draft.json"), JSON.stringify(draft));
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  test("renders right to left with Hebrew labels, readable contact details and a passing gate", async () => {
    const rendered = await js("render", "--draft", join(dir, "draft.json"), "--job", join(dir, "job.txt"), "--layout", "modern", "--yes");
    expect(rendered.ok, JSON.stringify(rendered)).toBe(true);
    const gate = await js("gate", "--company", company, "--role", role, "--market", "il", "--verbose");
    const failing = (gate.data?.documents ?? []).flatMap((d: { docType: string; gates: Array<{ gate: string; pass: boolean | null; detail: string }> }) => d.gates.filter((g) => g.pass === false && g.gate !== "layout:density").map((g) => `${d.docType} ${g.gate}: ${g.detail}`));
    expect(failing).toEqual([]);

    const paths = [...new Bun.Glob("assets/applications/**/*.pdf").scanSync(dir)].map((p) => join(dir, p));
    expect(paths).toHaveLength(2);
    const cv = paths.find((p) => p.endsWith("_CV.pdf"))!;
    expect(existsSync(cv)).toBe(true);
    const text = Bun.spawnSync(["pdftotext", "-layout", cv, "-"]).stdout.toString();
    expect(text).toContain("alex@example.com");
    expect(text).toContain("+1 555 0100");
    expect(extractedHeadings(text)).toEqual(["profile", "skills", "experience", "education", "certifications"]);
    expect(text).not.toMatch(/Languages:|\bExperience\b/);
    const letter = Bun.spawnSync(["pdftotext", "-layout", paths.find((p) => p !== cv)!, "-"]).stdout.toString();
    expect(letter).toContain("לכבוד");
    expect(letter).not.toMatch(/Dear|Re:/);
    if (process.env.KEEP_PDF) Bun.spawnSync(["cp", ...paths, process.env.KEEP_PDF]);
  }, 60_000);
});
