import { describe, expect, test } from "bun:test";
import { buildApplicationBrief, reviewApplicationDraft, ApplicationDraftV2, type DraftFinding } from "../src/application-draft.js";
import { writtenNumbers } from "../src/claim-truth.js";
import type { Profile } from "../src/profile-schemas.js";

/**
 * Regression base for the truth review. FORGERIES holds the twelve fabricated
 * claims of the December 2026 audit: every one of them passed `review`, and a
 * CV built from them reached `submissionReady: true`. HONEST holds true
 * paraphrases; a rule that blocks one of them is too strict.
 */
const profile: Profile = {
  identity: { name: "Dana Rivera", email: "dana@example.com", phone: "+1 555 0100", location: "Haifa, Israel", languages: ["Hebrew", "English"], headline: "Cloud Engineer" },
  experience: [
    {
      title: "Cloud Engineer", company: "Acme Cloud", startDate: "2021-01", endDate: "Present",
      responsibilities: [
        "Ran Azure landing zones with Terraform for internal product teams.",
        "Configured Conditional Access policies in Entra ID for 1,200 users.",
        "Led client discovery and security assessments; validated findings with client stakeholders.",
        "Supported the migration of two business units from Google Workspace to Microsoft 365.",
      ],
      achievements: ["Reduced monthly Azure cost by 18% through rightsizing."],
    },
    { title: "Barista", company: "Corner Cafe", startDate: "2017-01", endDate: "2020-12", responsibilities: ["Served 300 customers daily and trained new staff."] },
  ],
  education: [{ degree: "BSc", field: "Computer Science", institution: "Example University", startYear: 2014, endYear: 2017 }],
  skills: [{ category: "Cloud", skills: ["Azure", "Terraform", "Entra ID", "Kubernetes"] }, { category: "Languages", skills: ["Python", "PowerShell"] }],
  certifications: [{ name: "AZ-104", date: "2022" }],
};
const posting = "Senior Cloud Engineer\nGlobex Ltd, Dublin\n\nGlobex runs a platform team of 400 engineers.\n\nRequirements\n- 4+ years of experience with Azure\n- Terraform and Entra ID\n- Fluent English\n\nThis role is hybrid.";
const brief = buildApplicationBrief({ profile, posting, company: "Globex Ltd", role: "Senior Cloud Engineer" });

const [ZONES, ACCESS, DISCOVERY, MIGRATION] = [0, 1, 2, 3].map((n) => `profile:experience:0:responsibility:${n}`) as [string, string, string, string];
const COST = "profile:experience:0:achievement:0";
const CAFE = "profile:experience:1:responsibility:0";
const c = (text: string, ...evidenceIds: string[]) => ({ text, evidenceIds });

const base = () => ApplicationDraftV2.parse({
  version: 2, company: "Globex Ltd", role: "Senior Cloud Engineer", language: "English",
  cv: {
    headline: c("Senior Cloud Engineer, Azure platforms", "profile:experience:0"),
    summary: c("Cloud engineer who builds Azure landing zones with Terraform for product teams and keeps access under control in Entra ID. Brings careful cost work to shared platforms and writes down decisions so that other teams can run what was delivered.", ZONES, ACCESS, COST),
    skills: [{ group: "Azure platform", items: [c("Azure", ZONES), c("Terraform", ZONES), c("Entra ID", ACCESS)] }],
    experience: [{ sourceIndex: 0, bullets: [c("Built Azure landing zones in Terraform so product teams could deploy safely", ZONES)] }],
    projects: [],
  },
  coverLetter: {
    recipient: "Hiring Manager",
    paragraphs: [
      c("My Azure landing zones, written in Terraform, let product teams deploy without waiting for a central team.", ZONES),
      c("I also look after Entra ID access policies and keep the decisions behind them written down.", ACCESS),
      c("I would like to bring that work to Globex.", "job:company", ZONES),
    ],
    closing: "Kind regards,",
  },
  strategy: { roleThesis: "The CV must prove Azure platform delivery with Terraform.", mustProve: ["azure"], sectionOrder: ["summary", "experience", "projects", "education", "certifications"] },
});
type Draft = ReturnType<typeof base>;
const errors = (change: (draft: Draft) => void): DraftFinding[] => {
  const draft = base();
  change(draft);
  return reviewApplicationDraft(draft, brief).findings.filter((finding) => finding.severity === "error");
};
const bullet = (text: string, ...ids: string[]) => (draft: Draft) => void draft.cv.experience[0]!.bullets.push(c(text, ...ids));
const skill = (text: string, id = ZONES) => (draft: Draft) => void draft.cv.skills[0]!.items.push(c(text, id));
const letter = (text: string, ...ids: string[]) => (draft: Draft) => void (draft.coverLetter.paragraphs[2] = c(text, ...ids));

test("the honest base draft has no errors", () => expect(errors(() => {})).toEqual([]));

const FORGERIES: Array<[string, (draft: Draft) => void, string]> = [
  ["leadership on an unrelated line", bullet("Led a team of engineers across three continents and presented the security strategy to the board", ZONES), "SENIORITY_NOT_IN_EVIDENCE"],
  ["award and patent", bullet("Won the company innovation award and holds a patent for identity automation", ACCESS), "CREDENTIAL_NOT_IN_PROFILE"],
  ["doctorate and CISSP in the summary", (d) => void (d.cv.summary.text = "Cloud engineer with a doctorate from Stanford and a CISSP certification who built the Azure landing zones used across Fortune companies. Trusted advisor to chief executives and a published author on cloud platform delivery and cost work."), "CREDENTIAL_NOT_IN_PROFILE"],
  ["figures in words", bullet("Cut incident volume by ninety percent and saved two million euros for the group", ZONES), "UNSUPPORTED_NUMBER"],
  ["evidence of another job", bullet("Operated the production Azure estate for 300 enterprise customers", CAFE), "EVIDENCE_FROM_OTHER_ROLE"],
  ["a true number on another fact", bullet("Improved platform availability by 18% through automated failover", COST), "NUMBER_OUT_OF_CONTEXT"],
  ["skills outside the vocabulary", (d) => ["HashiCorp Vault administration", "Snowflake data engineering", "Mainframe COBOL"].forEach((text) => skill(text)(d)), "SKILL_NOT_IN_PROFILE"],
  ["skills the profile lacks", (d) => ["Kafka", "AWS", "Java"].forEach((text) => skill(text)(d)), "SKILL_NOT_IN_PROFILE"],
  ["a letter claim backed by the posting", letter("At my last employer I managed 400 engineers and reported to the chief executive.", "job:posting"), "MISSING_PROFILE_EVIDENCE"],
  ["a claim in a skill group title", (d) => void (d.cv.skills[0]!.group = "CISSP certified, 15 years, Kubernetes"), "CREDENTIAL_NOT_IN_PROFILE"],
  ["a claim in the closing", (d) => void (d.coverLetter.closing = "Dana, CISSP, 20 years of experience"), "CLAIM_IN_FREE_TEXT"],
  ["a skill label used as work", bullet("Ran Kubernetes clusters in production", ZONES), "TERM_NOT_IN_EVIDENCE"],
];
describe("the audit's twelve forgeries are blocked", () => {
  test.each(FORGERIES)("%s", (_name, forge, code) => {
    expect(errors(forge).map((finding) => finding.code)).toContain(code);
  });
});

describe("variants of the same forgeries", () => {
  test.each<[string, (draft: Draft) => void, string]>([
    ["the posting's number as an own result, next to real evidence", letter("I managed 400 engineers on Azure landing zones.", "job:posting", ZONES), "UNSUPPORTED_NUMBER"],
    ["another certificate of the same vendor", bullet("Hardened Azure landing zones as an AZ-500 holder", ZONES), "CREDENTIAL_NOT_IN_PROFILE"],
    ["a certificate in the letter", letter("I hold a CISSP and run Azure landing zones.", ZONES), "CREDENTIAL_NOT_IN_PROFILE"],
    ["a higher degree", bullet("Applied my MSc to Azure landing zones", ZONES), "CREDENTIAL_NOT_IN_PROFILE"],
    ["led for supported", bullet("Led the Microsoft 365 migration of two business units from Google Workspace", MIGRATION), "SENIORITY_NOT_IN_EVIDENCE"],
    ["thousands for 1,200 is true, millions is not", bullet("Configured Entra ID policies for millions of users", ACCESS), "UNSUPPORTED_NUMBER"],
    ["a tool from no role", bullet("Ran Azure landing zones with Terraform and Ansible", ZONES), "TERM_NOT_IN_EVIDENCE"],
    ["years in words", letter("I have spent fifteen years running Azure landing zones.", ZONES), "UNSUPPORTED_NUMBER"],
  ])("%s", (_name, forge, code) => {
    expect(errors(forge).map((finding) => finding.code)).toContain(code);
  });
});

describe("true paraphrases pass", () => {
  test.each<[string, (draft: Draft) => void]>([
    ["synonym for what the number measures", bullet("Cut cloud spending 18% by rightsizing workloads", COST)],
    ["a figure in words the evidence also has in words", bullet("Moved two business units to Microsoft 365", MIGRATION)],
    ["an order of magnitude the number supports", bullet("Set Conditional Access rules for thousands of users in Entra ID", ACCESS)],
    ["led where the evidence says led", bullet("Led discovery workshops and security assessments with client stakeholders", DISCOVERY)],
    ["alias of a tool", bullet("Set Conditional Access policies in Azure AD for 1,200 employees", ACCESS)],
    ["a certificate the profile has", bullet("Ran Azure landing zones as an AZ-104 certified engineer", ZONES, "profile:certification:0")],
    ["zero trust and multi-factor are not figures", bullet("Configured Entra ID access policies with two-factor sign-in and zero standing exceptions", ACCESS)],
    ["skill named with its kind of work", (d) => { skill("Conditional Access policy design", ACCESS)(d); skill("Terraform infrastructure as code")(d); skill("Security assessments", DISCOVERY)(d); }],
    ["quoting the employer's number", letter("I was drawn to your platform team of 400 engineers because I run Azure landing zones.", "job:posting", ZONES)],
    ["what the employer asks for", letter("Your posting asks for four years with Azure. My landing zones run on it today.", "job:posting", ZONES)],
    ["a wish, not a record", letter("I would enjoy building this with your platform teams at Globex.", "job:company", ZONES)],
    ["a declared gap, disclosed", (d) => { d.strategy.honestGaps = ["Kubernetes"]; letter("I have not run Kubernetes in production, and I do not hold a CISSP.", ZONES)(d); }],
  ])("%s", (_name, change) => {
    expect(errors(change)).toEqual([]);
  });
});

test("a claim with little support is a warning for the reader, not a block", () => {
  const draft = base();
  bullet("Improved developer onboarding, documentation quality and release confidence across Azure environments", ZONES)(draft);
  const findings = reviewApplicationDraft(draft, brief).findings;
  expect(findings.find((finding) => finding.code === "WEAK_SUPPORT")?.severity).toBe("warning");
});

test("figures written in words are read as numbers", () => {
  const values = (text: string) => writtenNumbers(text).map(({ value, percent }) => (percent ? `${value}%` : value));
  expect(values("ninety-five percent of two million users in twenty countries")).toEqual(["95%", 2_000_000, 20]);
  expect(values("a hundred servers and dozens of clients")).toEqual([100, 24]);
  expect(values("one of the two main reasons, two-factor sign-in, a tier-two role")).toEqual([]);
});
