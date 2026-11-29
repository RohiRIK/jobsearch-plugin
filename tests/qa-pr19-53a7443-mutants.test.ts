/**
 * QA @ 53a7443: tests that kill the surviving mutants of the second PR 4
 * follow-up (duty-line index edges, every brief field in the digest).
 * Every example below is synthetic test data for the fixture persona.
 */
import { describe, expect, test } from "bun:test";
import { buildApplicationBrief, reviewApplicationDraft, type ApplicationBrief, type ApplicationDraft } from "../src/application-draft.js";
import { CRITIQUE_SECTIONS, critiqueDraft, criticCriteria, draftDigest, type CritiqueResult } from "../src/critique.js";
import { applicationPosting, applicationProfile, validApplicationDraftV2 } from "./fixtures/application.js";

function copiedDuty(responsibilities: string[], text: string) {
  const profile = structuredClone(applicationProfile);
  profile.experience![0].responsibilities = responsibilities;
  const brief = buildApplicationBrief({ profile, posting: applicationPosting, company: "Acme", role: "Platform Engineer" });
  const draft = validApplicationDraftV2();
  draft.cv.experience[0].bullets[1] = { text, evidenceIds: ["profile:experience:0"] };
  return reviewApplicationDraft(draft, brief).findings.find((finding) => finding.code === "RAW_PARAPHRASE" && finding.path === "cv.experience.0.bullets.1");
}

describe("RAW_PARAPHRASE duty-line index", () => {
  // 12 words = 10 trigrams; the duty holds the first 9 words = 7 of them, exactly the 0.7 threshold.
  const bullet = "Maintained deployment tooling with the security team across nine regional release trains.";
  const duty = "Maintained deployment tooling with the security team across nine.";

  test("a bullet sharing exactly the threshold with one duty is flagged", () => {
    expect(copiedDuty([duty], bullet)?.message).toContain("profile:experience:0:responsibility:0");
  });

  test("the finding names the duty that was copied, not the first duty", () => {
    expect(copiedDuty(["Ran weekly on-call handoffs for the platform group.", duty], bullet)?.message).toContain("profile:experience:0:responsibility:1");
  });

  test("when two duties are copied, the first one is named (as the linear scan did)", () => {
    expect(copiedDuty([duty, `${duty} Also on call.`], bullet)?.message).toContain("profile:experience:0:responsibility:0");
  });
});

describe("every brief field in the digest re-targets the critique", () => {
  const brief = buildApplicationBrief({ profile: applicationProfile, posting: applicationPosting, company: "Acme", role: "Platform Engineer" });
  const draft = validApplicationDraftV2() as ApplicationDraft;
  const scored: CritiqueResult = {
    version: 1,
    draftDigest: draftDigest(draft, brief),
    sections: CRITIQUE_SECTIONS.filter((section) => section !== "projects" || draft.cv.projects.length > 0).map((section) => ({
      section,
      scores: Object.fromEntries(criticCriteria(section).map((criterion) => [criterion.id, 5])),
      failingPatterns: [],
      rewriteHint: "",
    })),
  };
  const moved = brief.evidence.map((item) => (item.id === "profile:experience:0:achievement:0" ? { ...item, id: "profile:experience:0:responsibility:7" } : item));
  test.each([
    ["company", { ...brief, company: "Globex" }],
    ["role", { ...brief, role: "Staff SRE" }],
    ["language", { ...brief, language: "German" }],
    ["market", { ...brief, market: "de" }],
    ["an evidence id", { ...brief, evidence: moved }],
  ] as Array<[string, ApplicationBrief]>)("another %s is CRITIQUE_INVALID", (_name, other) => {
    expect(draftDigest(draft, other)).not.toBe(draftDigest(draft, brief));
    expect(critiqueDraft(draft, other, reviewApplicationDraft(draft, other), scored, 0).critique.status).toBe("invalid");
  });
});
