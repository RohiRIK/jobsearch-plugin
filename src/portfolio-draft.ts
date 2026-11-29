/**
 * Portfolio v2, steps 2-3 (AUDIT.md §4.5, §4.6): the PortfolioDraft contract a
 * writer returns for a PortfolioBrief, and its deterministic review.
 *
 * The review applies the CV's claim, number and banned-phrase checks to every
 * field, plus the portfolio ones: FRAME_INCOMPLETE (a featured case study
 * without its required frame), NARRATIVE_ORDER (sections out of blueprint
 * order) and UNAPPROVED_SOURCE (a restricted or unreviewed project). Errors
 * block render; warnings are shown to the user.
 */
import { z } from "zod";
import { findBannedPhrases } from "./banned-phrases.js";
import { EvidenceClaim, containsTerm, unsupportedFigures, projectEvidenceId, type DraftFinding, type EvidenceItem } from "./application-draft.js";
import { FRAME_FIELDS, PORTFOLIO_SECTIONS, type FrameField, type PortfolioSection } from "./portfolio-blueprint.js";
import { CONTACT_LINKS, type PortfolioBrief } from "./portfolio-plan.js";
import { RAW_PARAPHRASE_THRESHOLD, trigramOverlap, trigrams, wordsOf } from "./prose-checks.js";
import { findPlaceholderMetrics } from "./section-rubrics.js";
import { matchProfileSkill } from "./skill-vocabulary.js";

const slug = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,80}$/);

const FeaturedProject = z.object({
  slug,
  problem: EvidenceClaim.optional(),
  approach: EvidenceClaim.optional(),
  execution: EvidenceClaim.optional(),
  outcome: EvidenceClaim.optional(),
  role: EvidenceClaim.optional(),
});
export type FeaturedProject = z.infer<typeof FeaturedProject>;

export const PortfolioDraft = z.object({
  version: z.literal(1),
  company: z.string().min(1).max(120),
  role: z.string().min(1).max(120),
  language: z.string().min(2).max(40),
  sectionOrder: z.array(z.enum(PORTFOLIO_SECTIONS)).min(1).max(PORTFOLIO_SECTIONS.length),
  hero: z.object({ roleLine: EvidenceClaim, valueProp: EvidenceClaim }),
  positioning: EvidenceClaim.optional(),
  featured: z.array(FeaturedProject).min(1).max(5),
  compact: z.array(z.object({ slug, oneLine: EvidenceClaim })).max(12).default([]),
  capabilities: z.array(z.object({ group: z.string().min(2).max(60), items: z.array(EvidenceClaim).min(1).max(8) })).max(6).default([]),
  experience: z.array(z.object({ sourceIndex: z.number().int().min(0), oneLine: EvidenceClaim })).max(12).default([]),
  contact: z.object({ links: z.array(z.enum(CONTACT_LINKS)).max(CONTACT_LINKS.length) }),
});
export type PortfolioDraft = z.infer<typeof PortfolioDraft>;

export interface PortfolioReview {
  pass: boolean;
  findings: DraftFinding[];
  metrics: { featured: number; compact: number; evidenceItemsUsed: number; frameComplete: number };
}

/** Every claim in the draft with its review path and the project it belongs to, if any. */
export function portfolioClaims(draft: PortfolioDraft): Array<{ path: string; claim: EvidenceClaim; project?: string; field?: FrameField | "oneLine" }> {
  const claims: Array<{ path: string; claim: EvidenceClaim; project?: string; field?: FrameField | "oneLine" }> = [
    { path: "hero.roleLine", claim: draft.hero.roleLine },
    { path: "hero.valueProp", claim: draft.hero.valueProp },
  ];
  if (draft.positioning) claims.push({ path: "positioning", claim: draft.positioning });
  draft.featured.forEach((entry, index) => {
    for (const field of FRAME_FIELDS) {
      const claim = entry[field];
      if (claim) claims.push({ path: `featured.${index}.${field}`, claim, project: entry.slug, field });
    }
  });
  draft.compact.forEach((entry, index) => claims.push({ path: `compact.${index}.oneLine`, claim: entry.oneLine, project: entry.slug, field: "oneLine" }));
  draft.capabilities.forEach((group, groupIndex) => group.items.forEach((claim, itemIndex) => claims.push({ path: `capabilities.${groupIndex}.items.${itemIndex}`, claim })));
  draft.experience.forEach((entry, index) => claims.push({ path: `experience.${index}.oneLine`, claim: entry.oneLine }));
  return claims;
}

/** The sections the draft has content for. */
export function filledSections(draft: PortfolioDraft): Set<PortfolioSection> {
  const filled = new Set<PortfolioSection>(["hero"]);
  if (draft.positioning) filled.add("positioning");
  if (draft.featured.length) filled.add("featured");
  if (draft.capabilities.length) filled.add("capabilities");
  if (draft.experience.length) filled.add("experience");
  if (draft.compact.length) filled.add("more");
  if (draft.contact.links.length) filled.add("contact");
  return filled;
}

/** Text that is a slot left unfilled, not content. */
const PLACEHOLDER_TEXT = /\b(?:lorem ipsum|tbd|tba|todo|fixme|coming soon|insert (?:here|your|a|the)|your name|company name|placeholder)\b|\[[^\]]{0,40}\]|\{\{|\}\}|<[a-z][^>]{0,40}>|^\s*(?:n\/a|-|\.\.\.|…)\s*$/i;
/** Copy that describes the tool instead of the candidate (AUDIT.md F13). */
const TOOL_BRANDING = /\b(?:generated (?:by|with|using)|made with|built with (?:the )?(?:ai-job-search|jobsearch)|ai-job-search|jobsearch (?:plugin|portfolio generator)|portfolio generator)\b/i;
/** A vague outcome word; fine with a figure or scope from the evidence, a warning without one. */
const VAGUE_OUTCOME = /\b(?:significant(?:ly)?|greatly|dramatically|substantial(?:ly)?|huge|massive(?:ly)?|various|numerous|added value|improved efficiency|positive impact)\b/i;

function words(text: string): number {
  return wordsOf(text).length;
}

/** True when `order` lists sections in blueprint order (a subsequence, no repeats). */
export function followsBlueprintOrder(order: readonly string[], blueprintOrder: readonly string[]): boolean {
  let cursor = -1;
  for (const section of order) {
    const at = blueprintOrder.indexOf(section);
    if (at <= cursor) return false;
    cursor = at;
  }
  return true;
}

export function reviewPortfolioDraft(draftInput: unknown, brief: PortfolioBrief): PortfolioReview {
  const parsed = PortfolioDraft.safeParse(draftInput);
  if (!parsed.success) {
    return {
      pass: false,
      findings: parsed.error.issues.slice(0, 20).map((issue) => ({ severity: "error" as const, code: "INVALID_DRAFT", message: issue.message, path: issue.path.join(".") })),
      metrics: { featured: 0, compact: 0, evidenceItemsUsed: 0, frameComplete: 0 },
    };
  }
  const draft = parsed.data;
  const blueprint = brief.blueprint;
  const findings: DraftFinding[] = [];
  const evidenceById = new Map(brief.evidence.map((item) => [item.id, item]));
  const used = new Set<string>();

  if (draft.company !== brief.company || draft.role !== brief.role) {
    findings.push({ severity: "error", code: "CONTEXT_MISMATCH", message: "Draft company/role does not match the prepared brief." });
  }

  // Order and required sections (NARRATIVE_ORDER).
  if (!followsBlueprintOrder(draft.sectionOrder, blueprint.sectionOrder)) {
    findings.push({ severity: "error", code: "NARRATIVE_ORDER", message: `sectionOrder must follow the ${blueprint.name} blueprint order (${blueprint.sectionOrder.join(" > ")}), each section once.`, path: "sectionOrder" });
  }
  const filled = filledSections(draft);
  for (const section of blueprint.requiredSections) {
    if (!filled.has(section) || !draft.sectionOrder.includes(section)) {
      findings.push({ severity: "error", code: "SECTION_MISSING", message: `The ${blueprint.name} blueprint requires a ${section} section.`, path: section });
    }
  }
  for (const section of filled) {
    if (!draft.sectionOrder.includes(section)) {
      findings.push({ severity: "warning", code: "SECTION_NOT_ORDERED", message: `The draft fills ${section} but sectionOrder leaves it out, so it will not render.`, path: section });
    }
  }

  // Project sources (UNAPPROVED_SOURCE, UNKNOWN_PROJECT, duplicates, count).
  const excluded = new Map(brief.projects.excluded.map((item) => [item.slug, item.reason]));
  const offered = new Set([...brief.projects.featured, ...brief.projects.compact].map((item) => item.slug));
  const seen = new Set<string>();
  const projectEntries = [
    ...draft.featured.map((entry, index) => ({ slug: entry.slug, path: `featured.${index}` })),
    ...draft.compact.map((entry, index) => ({ slug: entry.slug, path: `compact.${index}` })),
  ];
  for (const { slug, path } of projectEntries) {
    if (excluded.has(slug)) {
      findings.push({ severity: "error", code: "UNAPPROVED_SOURCE", message: `Project '${slug}' is ${excluded.get(slug)} and is never published; approve it with \`jobsearch run projects approve\` first, or leave it out.`, path });
    } else if (!evidenceById.has(projectEvidenceId(slug)) || !offered.has(slug)) {
      findings.push({ severity: "error", code: "UNKNOWN_PROJECT", message: `Project '${slug}' is not one of the brief's publishable projects.`, path });
    }
    if (seen.has(slug)) findings.push({ severity: "error", code: "DUPLICATE_PROJECT", message: `Project '${slug}' appears more than once.`, path });
    seen.add(slug);
  }
  // A project that conflicts with the posting's domain is publishable but not
  // evidence for this role, so it never makes leaving it out an error.
  const publishableCount = [...brief.projects.featured, ...brief.projects.compact].filter((item) => !item.domainConflict).length;
  if (draft.featured.length > blueprint.featured.max) {
    findings.push({ severity: "error", code: "FEATURED_COUNT", message: `Feature at most ${blueprint.featured.max} projects; move the rest to compact.`, path: "featured" });
  } else if (draft.featured.length < blueprint.featured.min) {
    // Fewer approved projects than the blueprint asks for is the profile's
    // limit, not the writer's: a warning, never a padded case study.
    const severity = publishableCount >= blueprint.featured.min ? "error" : "warning";
    findings.push({ severity, code: "FEATURED_COUNT", message: `The ${blueprint.name} blueprint features ${blueprint.featured.min}-${blueprint.featured.max} projects; the draft has ${draft.featured.length}.`, path: "featured" });
  }
  if (draft.compact.length > blueprint.compact.max) {
    findings.push({ severity: "error", code: "COMPACT_COUNT", message: `At most ${blueprint.compact.max} compact projects.`, path: "compact" });
  }

  // Frame (FRAME_INCOMPLETE) and its grounding in the project's own evidence.
  let frameComplete = 0;
  for (const [index, entry] of draft.featured.entries()) {
    const missing = blueprint.requiredFrame.filter((field) => {
      const claim = entry[field];
      return !claim || words(claim.text) < 3 || PLACEHOLDER_TEXT.test(claim.text);
    });
    if (missing.length) {
      findings.push({ severity: "error", code: "FRAME_INCOMPLETE", message: `Case study '${entry.slug}' needs ${missing.join(", ")}: each from the evidence, never a filler line.`, path: `featured.${index}` });
    } else frameComplete += 1;
    const own = projectEvidenceId(entry.slug);
    const cites = FRAME_FIELDS.some((field) => entry[field]?.evidenceIds.includes(own));
    if (!cites) {
      findings.push({ severity: "error", code: "FRAME_NOT_GROUNDED", message: `Case study '${entry.slug}' never cites its own evidence (${own}).`, path: `featured.${index}` });
    }
    for (const field of FRAME_FIELDS) {
      if (entry[field] && !blueprint.frame.includes(field)) {
        findings.push({ severity: "warning", code: "FRAME_FIELD_UNUSED", message: `The ${blueprint.name} blueprint has no ${field} field; it will not render.`, path: `featured.${index}.${field}` });
      }
    }
  }
  for (const [index, entry] of draft.compact.entries()) {
    if (!entry.oneLine.evidenceIds.includes(projectEvidenceId(entry.slug))) {
      findings.push({ severity: "error", code: "FRAME_NOT_GROUNDED", message: `Compact project '${entry.slug}' must cite ${projectEvidenceId(entry.slug)}.`, path: `compact.${index}.oneLine` });
    }
  }

  // Experience references.
  for (const [index, entry] of draft.experience.entries()) {
    if (!brief.experience.some((item) => item.sourceIndex === entry.sourceIndex)) {
      findings.push({ severity: "error", code: "UNKNOWN_EXPERIENCE", message: `No profile experience at index ${entry.sourceIndex}.`, path: `experience.${index}` });
    } else if (!entry.oneLine.evidenceIds.some((id) => id === `profile:experience:${entry.sourceIndex}` || id.startsWith(`profile:experience:${entry.sourceIndex}:`))) {
      findings.push({ severity: "error", code: "EXPERIENCE_NOT_GROUNDED", message: `Experience line ${index} must cite profile:experience:${entry.sourceIndex} or one of its lines.`, path: `experience.${index}.oneLine` });
    }
  }

  // Claims: evidence, numbers, phrases, placeholders, branding.
  const responsibilities = brief.evidence.filter((item) => /^profile:experience:\d+:responsibility:\d+$/.test(item.id)).map((item) => [item.id, trigrams(item.text)] as const);
  for (const { path, claim, field } of portfolioClaims(draft)) {
    const known = claim.evidenceIds.map((id) => evidenceById.get(id)).filter((item): item is EvidenceItem => Boolean(item));
    for (const id of claim.evidenceIds) {
      if (!evidenceById.has(id)) findings.push({ severity: "error", code: "UNKNOWN_EVIDENCE", message: `Unknown evidence id: ${id}`, path });
      else used.add(id);
    }
    const profileEvidence = known.filter((item) => item.source === "profile");
    if (profileEvidence.length === 0) {
      findings.push({ severity: "error", code: "MISSING_PROFILE_EVIDENCE", message: "Portfolio claims require profile evidence.", path });
    }
    for (const id of claim.evidenceIds) {
      const project = /^profile:project:(.+)$/.exec(id)?.[1];
      if (project && excluded.has(project)) findings.push({ severity: "error", code: "UNAPPROVED_SOURCE", message: `Cites ${excluded.get(project)} project '${project}'.`, path });
    }
    // Numbers come from the cited profile evidence only, as on the CV.
    for (const token of unsupportedFigures(claim.text, profileEvidence.map((item) => item.text))) {
      findings.push({ severity: "error", code: "UNSUPPORTED_NUMBER", message: `Number '${token}' is not present in the cited evidence.`, path });
    }
    for (const hit of findPlaceholderMetrics(claim.text)) {
      findings.push({ severity: "error", code: "PLACEHOLDER_METRIC", message: `'${hit.match}' stands in for a number; state the evidence's scope instead.`, path });
    }
    for (const hit of findBannedPhrases(claim.text)) {
      findings.push({ severity: "error", code: "BANNED_PHRASE", message: `Banned phrase '${hit.match}' (${hit.phrase}). ${hit.hint}`, path });
    }
    if (PLACEHOLDER_TEXT.test(claim.text)) {
      findings.push({ severity: "error", code: "PLACEHOLDER_TEXT", message: "Placeholder or template text; write the content from the evidence or omit the field.", path });
    }
    if (TOOL_BRANDING.test(claim.text)) {
      findings.push({ severity: "error", code: "TOOL_BRANDING", message: "The portfolio describes the candidate, not the tool that generated it.", path });
    }
    if (claim.evidenceIds.every((id) => id.startsWith("profile:skill:")) && path.startsWith("capabilities.")) {
      findings.push({ severity: "error", code: "SKILL_SELF_CITED", message: `Capability '${claim.text}' cites only a saved skill label; cite the responsibility, achievement or project that proves it.`, path });
    }
    if (field === "outcome" && VAGUE_OUTCOME.test(claim.text) && unsupportedFigures(claim.text, []).length === 0) {
      findings.push({ severity: "warning", code: "VAGUE_OUTCOME", message: "The outcome is vague; state the number or scope the evidence gives.", path });
    }
    if (field && field !== "oneLine") {
      const copied = responsibilities.find(([, grams]) => trigramOverlap(claim.text, grams) >= RAW_PARAPHRASE_THRESHOLD)?.[0];
      if (copied) findings.push({ severity: "warning", code: "RAW_PARAPHRASE", message: `This repeats ${copied} almost word for word; frame it as the case study's ${field}.`, path });
    }
    if (/—|\s--\s/.test(claim.text)) findings.push({ severity: "warning", code: "DASH_STYLE", message: "Use plain punctuation instead of em dashes or double hyphens.", path });
  }

  // Gaps are never a capability, anywhere in the portfolio.
  const profileText = brief.evidence.filter((item) => item.source === "profile").map((item) => item.text).join(" ");
  const portfolioText = portfolioClaims(draft).map((item) => item.claim.text).concat(draft.capabilities.map((group) => group.group)).join(" ");
  for (const gap of brief.gaps) {
    const skill = gap.replace(/^.*?:\s*/, "").replace(/\s+vs\s+.*$/, "").trim();
    if (!skill || containsTerm(profileText, skill) || matchProfileSkill(skill, profileText) === "alias") continue;
    if (containsTerm(portfolioText, skill)) findings.push({ severity: "error", code: "GAP_AS_CLAIM", message: `The portfolio claims an unsupported gap: ${skill}` });
  }

  // Contact: only links the profile has.
  for (const link of draft.contact.links) {
    if (!brief.contactLinks.includes(link)) findings.push({ severity: "error", code: "UNKNOWN_CONTACT", message: `The profile has no ${link}.`, path: "contact.links" });
  }

  // Lengths from the blueprint.
  const range = (path: string, text: string, [min, max]: readonly [number, number]) => {
    const count = words(text);
    if (count < min || count > max) findings.push({ severity: "warning", code: "LENGTH", message: `${count} words; the blueprint asks for ${min}-${max}.`, path });
  };
  range("hero.roleLine", draft.hero.roleLine.text, blueprint.words.roleLine);
  range("hero.valueProp", draft.hero.valueProp.text, blueprint.words.valueProp);
  if (draft.positioning) range("positioning", draft.positioning.text, blueprint.words.positioning);
  draft.featured.forEach((entry, index) => {
    for (const field of FRAME_FIELDS) if (entry[field]) range(`featured.${index}.${field}`, entry[field]!.text, blueprint.words.frameField);
  });
  draft.compact.forEach((entry, index) => range(`compact.${index}.oneLine`, entry.oneLine.text, blueprint.words.oneLine));
  draft.experience.forEach((entry, index) => range(`experience.${index}.oneLine`, entry.oneLine.text, blueprint.words.oneLine));

  return {
    pass: !findings.some((finding) => finding.severity === "error"),
    findings,
    metrics: { featured: draft.featured.length, compact: draft.compact.length, evidenceItemsUsed: used.size, frameComplete },
  };
}
