/** QA (qa-pat-grok), PR #20 @ d021489: regression tests for the QA findings. Synthetic data only. */
import { describe, expect, test } from "bun:test";
import { getBlueprint } from "../src/portfolio-blueprint.js";
import { buildPortfolioBrief } from "../src/portfolio-plan.js";
import { reviewPortfolioDraft } from "../src/portfolio-draft.js";
import { critiquePortfolio } from "../src/portfolio-critique.js";
import { renderPortfolio } from "../src/portfolio-render.js";
import { getTemplate } from "../src/portfolio-templates.js";
import { portfolioPosting, portfolioProfile, validPortfolioDraft } from "./fixtures/portfolio.js";

const profile = portfolioProfile();
const brief = buildPortfolioBrief({ profile, posting: portfolioPosting, company: "Acme", role: "Platform Engineer" });

describe("M1: a domain-conflicting project never makes FEATURED_COUNT an error", () => {
  const ml = structuredClone(profile);
  ml.projects = [
    { slug: "rag-helper", name: "RAG Helper", kind: "work", summary: "Retrieval-augmented LLM assistant for internal docs.", domains: ["ml-ai"], stack: ["Python", "PyTorch"], impact: "Answers support questions.", disclosure: "approved" },
    { slug: "intune-scripts", name: "Intune Scripts", kind: "work", summary: "Endpoint management scripts for laptops.", domains: ["endpoint-management"], stack: ["PowerShell"], impact: "Enrolled laptops.", disclosure: "approved" },
  ];
  const posting = "Machine Learning Engineer. Requirements: PyTorch, LLM fine-tuning, RAG pipelines, Python. Build ML models for retrieval.";
  const local = buildPortfolioBrief({ profile: ml, posting, company: "Acme", role: "Machine Learning Engineer" });
  test("the brief marks the conflict", () => {
    expect(local.projects.featured.find((p) => p.slug === "intune-scripts")?.domainConflict).toBe(true);
    expect(local.projects.featured.find((p) => p.slug === "rag-helper")?.domainConflict).toBe(false);
  });
  test("featuring only the fitting project is a warning", () => {
    const draft = validPortfolioDraft();
    draft.role = "Machine Learning Engineer";
    draft.featured = [{
      slug: "rag-helper",
      problem: { text: "Support needed answers from internal docs.", evidenceIds: ["profile:project:rag-helper"] },
      approach: { text: "A retrieval-augmented LLM assistant for internal docs.", evidenceIds: ["profile:project:rag-helper"] },
      outcome: { text: "It answers support questions from the docs.", evidenceIds: ["profile:project:rag-helper"] },
    }];
    const counts = reviewPortfolioDraft(draft, local).findings.filter((f) => f.code === "FEATURED_COUNT");
    expect(counts.map((f) => f.severity)).toEqual(["warning"]);
  });
});

describe("M2: the PDF check requires the page's prose, not only its headings", () => {
  test("every printed claim is required text", () => {
    const draft = validPortfolioDraft();
    const page = renderPortfolio({ draft, profile, blueprint: getBlueprint()! });
    const claims = [draft.hero.valueProp.text, draft.positioning!.text, ...draft.featured.flatMap((f) => [f.problem, f.approach, f.execution, f.outcome, f.role].filter(Boolean).map((c) => c!.text)), ...draft.experience.map((e) => e.oneLine.text), ...draft.capabilities.flatMap((g) => g.items.map((i) => i.text))];
    for (const text of claims) expect(page.requiredText).toContain(text);
  });
  test("a right-to-left page keeps the heading-only check", () => {
    const draft = validPortfolioDraft();
    draft.language = "Hebrew";
    expect(renderPortfolio({ draft, profile, blueprint: getBlueprint()! }).requiredText).not.toContain(draft.hero.valueProp.text);
  });
  test("capability groups print in one column", () => {
    expect(renderPortfolio({ draft: validPortfolioDraft(), profile, blueprint: getBlueprint()! }).html).toContain(".groups{display:block}");
  });
});

describe("L1: a score for a criterion that was not asked for is CRITIQUE_INVALID", () => {
  test("a stray criterion id fails closed", () => {
    const draft = validPortfolioDraft();
    const review = reviewPortfolioDraft(draft, brief);
    const env = critiquePortfolio(draft, brief, review).critique;
    const sections = env.sections.map(({ section, criteria }) => ({ section, scores: Object.fromEntries(criteria.map((c) => [c.id, 5])) as Record<string, number>, failingPatterns: [], rewriteHint: "" }));
    sections[0]!.scores["featured.1"] = 0;
    const result = critiquePortfolio(draft, brief, review, { version: 1, kind: "portfolio", draftDigest: env.draftDigest, sections }, 0);
    expect(result.critique.status).toBe("invalid");
    expect(result.critique.next.action).not.toBe("ship");
  });
});

describe("L3: about lists an omitted Open source section", () => {
  test("no repositories puts Open source in placeholders", () => {
    const out = getTemplate("about").render({ profile, repos: [], maxRepos: 6 });
    expect(out.placeholders).toContain("Open source");
    expect(out.html).not.toContain(">Open source<");
  });
});
