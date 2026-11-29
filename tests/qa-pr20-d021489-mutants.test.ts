/**
 * QA (qa-pat-grok), PR #20 @ d021489: tests that kill the mutants the
 * portfolio-v2 suite let survive. Every example is synthetic test data for the
 * fixture persona.
 */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { getBlueprint } from "../src/portfolio-blueprint.js";
import { buildPortfolioBrief } from "../src/portfolio-plan.js";
import { reviewPortfolioDraft, type PortfolioDraft } from "../src/portfolio-draft.js";
import { critiquePortfolio, portfolioDigest } from "../src/portfolio-critique.js";
import { renderPortfolio } from "../src/portfolio-render.js";
import { unsupportedFigures } from "../src/application-draft.js";
import { getTemplate } from "../src/portfolio-templates.js";
import { portfolioPosting, portfolioProfile, validPortfolioDraft } from "./fixtures/portfolio.js";

const ROOT = resolve(import.meta.dir, "..");
const profile = portfolioProfile();
const brief = buildPortfolioBrief({ profile, posting: portfolioPosting, company: "Acme", role: "Platform Engineer" });
const claim = (text: string, ...evidenceIds: string[]) => ({ text, evidenceIds });
const extra = (i: number, kind: "work" | "personal" = "personal") => ({
  slug: `extra-${i}`, name: `Extra Tool ${i}`, kind, summary: `Terraform helper number ${i} for platform teams.`,
  domains: ["devops-platform"], stack: ["Terraform"], impact: "Removed a manual step.", disclosure: "approved" as const,
});
function briefWith(projects: unknown[], posting = portfolioPosting) {
  const local = structuredClone(profile);
  local.projects = [...profile.projects!, ...(projects as typeof profile.projects)!];
  return { profile: local, brief: buildPortfolioBrief({ profile: local, posting, company: "Acme", role: "Platform Engineer" }) };
}
const featuredFor = (slug: string) => ({
  slug,
  problem: claim("Teams needed one Terraform helper for this.", `profile:project:${slug}`),
  approach: claim("A Terraform helper for platform teams.", `profile:project:${slug}`),
  outcome: claim("It removed a manual step for the team.", `profile:project:${slug}`),
});
const find = (draft: unknown, local = brief) => reviewPortfolioDraft(draft, local).findings;
const has = (draft: unknown, code: string, extraMatch: Record<string, unknown> = {}, local = brief) =>
  find(draft, local).some((f) => f.code === code && Object.entries(extraMatch).every(([k, v]) => (f as unknown as Record<string, unknown>)[k] === v));

function answer(draft: PortfolioDraft, local = brief, score = 5) {
  const env = critiquePortfolio(draft, local, reviewPortfolioDraft(draft, local)).critique;
  return {
    version: 1, kind: "portfolio", draftDigest: env.draftDigest,
    sections: env.sections.map(({ section, criteria }) => ({ section, scores: Object.fromEntries(criteria.map((c) => [c.id, score])), failingPatterns: [], rewriteHint: "" })),
  };
}

describe("counts at the blueprint bounds (QA PR #20 @ d021489)", () => {
  test("featuring exactly featured.max is fine; one more is FEATURED_COUNT", () => {
    const { brief: local } = briefWith([extra(1), extra(2)]);
    const draft = validPortfolioDraft();
    draft.featured.push(featuredFor("extra-1"));
    expect(find(draft, local).map((f) => f.code)).not.toContain("FEATURED_COUNT");
    draft.featured.push(featuredFor("extra-2"));
    expect(has(draft, "FEATURED_COUNT", { severity: "error" }, local)).toBe(true);
  });

  test("compact.max compact projects is fine; one more is COMPACT_COUNT", () => {
    const { brief: local } = briefWith(Array.from({ length: 8 }, (_, i) => extra(i)));
    const draft = validPortfolioDraft();
    draft.sectionOrder = ["hero", "positioning", "featured", "capabilities", "experience", "more", "contact"];
    draft.featured.push(featuredFor(local.projects.featured[2]!.slug));
    draft.compact = local.projects.compact.map((p) => ({ slug: p.slug, oneLine: claim("A Terraform helper for platform teams.", `profile:project:${p.slug}`) }));
    expect(draft.compact.length).toBe(6);
    expect(find(draft, local).map((f) => f.code)).not.toContain("COMPACT_COUNT");
    const spare = [...local.evidence].map((e) => /^profile:project:(extra-\d+)$/.exec(e.id)?.[1]).find((s) => s && !draft.compact.some((c) => c.slug === s) && !draft.featured.some((f) => f.slug === s));
    draft.compact.push({ slug: spare!, oneLine: claim("A Terraform helper for platform teams.", `profile:project:${spare}`) });
    expect(has(draft, "COMPACT_COUNT", { severity: "error" }, local)).toBe(true);
  });

  test("a project in the ledger but outside featured+compact is UNKNOWN_PROJECT", () => {
    const { brief: local } = briefWith(Array.from({ length: 9 }, (_, i) => extra(i)));
    const offered = new Set([...local.projects.featured, ...local.projects.compact].map((p) => p.slug));
    const outside = local.evidence.map((e) => /^profile:project:(.+)$/.exec(e.id)?.[1]).find((s) => s && !offered.has(s))!;
    expect(outside).toBeDefined();
    const draft = validPortfolioDraft();
    draft.featured[1] = featuredFor(outside);
    expect(has(draft, "UNKNOWN_PROJECT", { path: "featured.1" }, local)).toBe(true);
  });

  test("the fourth-ranked project opens compact (no slot skipped)", () => {
    const { brief: local } = briefWith([extra(1), extra(2)]);
    expect(local.projects.featured.length).toBe(3);
    expect(local.projects.compact.length).toBe(1);
  });
});

describe("frame and grounding (QA PR #20 @ d021489)", () => {
  test("a two-word required frame field is FRAME_INCOMPLETE", () => {
    const draft = validPortfolioDraft();
    draft.featured[1]!.problem = claim("Manual checks.", "profile:project:release-dashboard");
    expect(has(draft, "FRAME_INCOMPLETE", { path: "featured.1" })).toBe(true);
  });

  test("a placeholder required frame field is FRAME_INCOMPLETE, not only PLACEHOLDER_TEXT", () => {
    const draft = validPortfolioDraft();
    draft.featured[1]!.outcome = claim("Outcome TBD after the next release.", "profile:project:release-dashboard");
    expect(has(draft, "FRAME_INCOMPLETE", { path: "featured.1" })).toBe(true);
  });

  test("a compact project must cite its own evidence", () => {
    const { brief: local } = briefWith([extra(1), extra(2)]);
    const draft = validPortfolioDraft();
    draft.sectionOrder = ["hero", "positioning", "featured", "capabilities", "experience", "more", "contact"];
    draft.featured.push(featuredFor("extra-1"));
    draft.compact = [{ slug: "extra-2", oneLine: claim("A Terraform helper for platform teams.", "profile:project:extra-1") }];
    expect(has(draft, "FRAME_NOT_GROUNDED", { path: "compact.0.oneLine" }, local)).toBe(true);
  });

  test("featuring a restricted project is UNAPPROVED_SOURCE on the entry itself", () => {
    const draft = validPortfolioDraft();
    draft.featured[1] = { ...featuredFor("release-dashboard"), slug: "client-vault" };
    const findings = find(draft).filter((f) => f.path === "featured.1");
    expect(findings.map((f) => f.code)).toContain("UNAPPROVED_SOURCE");
    expect(findings.map((f) => f.code)).not.toContain("UNKNOWN_PROJECT");
  });

  test("citing a restricted project anywhere is UNAPPROVED_SOURCE at that claim", () => {
    const draft = validPortfolioDraft();
    draft.hero.roleLine.evidenceIds.push("profile:project:client-vault");
    expect(has(draft, "UNAPPROVED_SOURCE", { path: "hero.roleLine" })).toBe(true);
  });
});

describe("claims (QA PR #20 @ d021489)", () => {
  const local = buildPortfolioBrief({ profile, posting: `${portfolioPosting} We run 40 services.`, company: "Acme", role: "Platform Engineer" });
  test("a number backed only by the cited posting is UNSUPPORTED_NUMBER", () => {
    const draft = validPortfolioDraft();
    draft.hero.valueProp = claim("I automate cloud environment delivery for 40 services with Python and Terraform.", "profile:experience:0:achievement:0", "job:posting");
    expect(has(draft, "UNSUPPORTED_NUMBER", { path: "hero.valueProp" }, local)).toBe(true);
  });

  test("a claim citing only job evidence is MISSING_PROFILE_EVIDENCE", () => {
    const draft = validPortfolioDraft();
    draft.hero.roleLine = claim("Platform engineer for secure delivery automation", "job:role");
    expect(has(draft, "MISSING_PROFILE_EVIDENCE", { path: "hero.roleLine" })).toBe(true);
  });

  test("a skill label next to real work is not SKILL_SELF_CITED; a skill label alone is", () => {
    const draft = validPortfolioDraft();
    draft.capabilities[0]!.items[0] = claim("Python", "profile:skill:0:0", "profile:experience:0:achievement:0");
    expect(find(draft).map((f) => f.code)).not.toContain("SKILL_SELF_CITED");
    draft.capabilities[0]!.items[0] = claim("Python", "profile:skill:0:0");
    expect(has(draft, "SKILL_SELF_CITED", { path: "capabilities.0.items.0" })).toBe(true);
  });

  test("a vague word outside the outcome is not VAGUE_OUTCOME", () => {
    const draft = validPortfolioDraft();
    draft.featured[0]!.problem = claim("Platform teams had various ways to deploy cloud environments.", "profile:project:delivery-pipeline");
    expect(find(draft).map((f) => f.code)).not.toContain("VAGUE_OUTCOME");
  });

  test("CONTEXT_MISMATCH on a different role", () => {
    const draft = validPortfolioDraft();
    draft.role = "Site Reliability Engineer";
    expect(has(draft, "CONTEXT_MISMATCH")).toBe(true);
  });

  test("LENGTH warns just above the blueprint range, not at its edge", () => {
    const draft = validPortfolioDraft();
    draft.hero.roleLine.text = "Platform engineer for secure delivery automation in cloud teams at real scale today";
    expect(draft.hero.roleLine.text.split(" ").length).toBe(13);
    expect(has(draft, "LENGTH", { path: "hero.roleLine", severity: "warning" })).toBe(true);
    draft.hero.roleLine.text = "Platform engineer for secure delivery automation in cloud teams at real scale";
    expect(find(draft).some((f) => f.code === "LENGTH" && f.path === "hero.roleLine")).toBe(false);
  });
});

describe("sections (QA PR #20 @ d021489)", () => {
  test("a required section left out of sectionOrder is SECTION_MISSING, and a filled one is SECTION_NOT_ORDERED", () => {
    const draft = validPortfolioDraft();
    draft.sectionOrder = draft.sectionOrder.filter((s) => s !== "contact");
    expect(has(draft, "SECTION_MISSING", { path: "contact" })).toBe(true);
    expect(has(draft, "SECTION_NOT_ORDERED", { path: "contact", severity: "warning" })).toBe(true);
  });

  test("an ordered but empty required positioning is SECTION_MISSING", () => {
    const draft = validPortfolioDraft();
    delete draft.positioning;
    expect(has(draft, "SECTION_MISSING", { path: "positioning" })).toBe(true);
  });

  test("render skips an ordered section with no content, and a contact section with no usable link", () => {
    const blueprint = getBlueprint()!;
    const draft = validPortfolioDraft();
    draft.capabilities = [];
    const bare = structuredClone(profile);
    delete bare.identity.email; delete bare.identity.linkedin; delete bare.identity.github; delete bare.identity.blog;
    const page = renderPortfolio({ draft, profile: bare, blueprint });
    expect(page.rendered).not.toContain("capabilities");
    expect(page.rendered).not.toContain("contact");
    expect(page.omitted).toEqual(expect.arrayContaining(["capabilities", "contact"]));
    expect(page.html).not.toContain('id="capabilities"');
    expect(page.html).not.toContain('id="contact"');
  });

  test("render escapes the hero role line and requires capability group names in the PDF", () => {
    const draft = validPortfolioDraft();
    draft.hero.roleLine.text = "Platform <b>engineer</b>";
    const page = renderPortfolio({ draft, profile, blueprint: getBlueprint()! });
    expect(page.html).toContain(`<p class="role">Platform &lt;b&gt;engineer&lt;/b&gt;</p>`);
    expect(page.requiredText).toContain("Delivery automation");
  });

  test("legacy templates print no heading for an omitted section", () => {
    const empty = { ...structuredClone(profile), skills: [], experience: [], education: [], certifications: [], projects: [] };
    for (const name of ["showcase", "modern", "minimal", "terminal"]) {
      const out = getTemplate(name).render({ profile: empty, repos: [], maxRepos: 6 });
      for (const section of out.placeholders) expect(out.html).not.toContain(`>${section}</h2>`);
    }
  });
});

describe("critic (QA PR #20 @ d021489)", () => {
  const draft = validPortfolioDraft();
  test("a score at CRITIC_PASS_SCORE ships", () => {
    expect(critiquePortfolio(draft, brief, reviewPortfolioDraft(draft, brief), answer(draft, brief, 4), 0).critique.next.action).toBe("ship");
  });

  test("a perfect critique never clears a deterministic error", () => {
    const broken = validPortfolioDraft();
    delete broken.featured[1]!.outcome;
    const result = critiquePortfolio(broken, brief, reviewPortfolioDraft(broken, brief), answer(broken), 0);
    expect(result.review.pass).toBe(false);
    expect(result.critique.status).toBe("failed");
    expect(result.critique.next.action).not.toBe("ship");
  });

  test.each([
    ["market", { market: "DE" }],
    ["language", { language: "German" }],
    ["blueprint", { blueprint: { ...brief.blueprint, name: "other" } }],
  ])("the digest binds the brief's %s", (_label, patch) => {
    expect(portfolioDigest(draft, { ...brief, ...patch } as typeof brief)).not.toBe(portfolioDigest(draft, brief));
  });
});

describe("± with a bare leading point (QA PR #20 @ d021489)", () => {
  test.each([["±0.5%", "±.5%"], ["±.5%", "±0.5%"]])("evidence %p backs claim %p", (evidence, text) => {
    expect(unsupportedFigures(`drift ${text}`, [`drift ${evidence}`])).toEqual([]);
  });
});

describe("brief ranking (QA PR #20 @ d021489)", () => {
  test("a project that does not fit the posting ranks after every fitting one, and still reaches the ledger", () => {
    const local = structuredClone(profile);
    local.projects!.push({ slug: "office-wiki", name: "Office Wiki", kind: "work", summary: "Internal wiki for the office team.", domains: [], stack: ["PHP"], disclosure: "approved" });
    const b = buildPortfolioBrief({ profile: local, posting: portfolioPosting, company: "Acme", role: "Platform Engineer" });
    const order = [...b.projects.featured, ...b.projects.compact].map((p) => p.slug);
    expect(order.indexOf("office-wiki")).toBeGreaterThan(order.indexOf("release-dashboard"));
    expect(b.evidence.map((e) => e.id)).toContain("profile:project:office-wiki");
  });
});

describe("portfolio review CLI exit codes (QA PR #20 @ d021489)", () => {
  let dir: string;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "qa-pr20-"));
    mkdirSync(join(dir, "home", "data"), { recursive: true });
    const draft = validPortfolioDraft();
    writeFileSync(join(dir, "profile.json"), JSON.stringify(profile));
    writeFileSync(join(dir, "job.txt"), portfolioPosting);
    writeFileSync(join(dir, "draft.json"), JSON.stringify(draft));
    writeFileSync(join(dir, "low.json"), JSON.stringify(answer(draft, brief, 2)));
    writeFileSync(join(dir, "junk.json"), "{not json");
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const review = (critique: string) => Bun.spawnSync([process.execPath, join(ROOT, "scripts/generate/portfolio.ts"), "review", "--draft", join(dir, "draft.json"), "--job", join(dir, "job.txt"), "--profile", join(dir, "profile.json"), "--critique", join(dir, critique)], { cwd: dir, env: { ...process.env, JOB_SEARCH_HOME: join(dir, "home") } });

  test.each([["low.json", "failed"], ["junk.json", "invalid"]])("review --critique %s exits 1 (%s)", (file, status) => {
    const result = review(file);
    expect(result.exitCode).toBe(1);
    expect(JSON.parse(result.stdout.toString()).critique.status).toBe(status);
  });
});
