/**
 * Portfolio blueprints (AUDIT.md §3, §4.5): the section order, featured-project
 * count and per-project frame a portfolio draft follows. The renderer takes the
 * order from here, never from a skin.
 *
 * Blueprints are bundled JSON under templates/portfolio/blueprints/, selected
 * by name from this registry, never by path, so a caller cannot point the
 * renderer at an arbitrary file.
 */
import { z } from "zod";
import caseStudy from "../templates/portfolio/blueprints/case-study.json";

export const PORTFOLIO_SECTIONS = ["hero", "positioning", "featured", "capabilities", "experience", "more", "contact"] as const;
export type PortfolioSection = (typeof PORTFOLIO_SECTIONS)[number];

export const FRAME_FIELDS = ["problem", "approach", "execution", "outcome", "role"] as const;
export type FrameField = (typeof FRAME_FIELDS)[number];

const Range = z.tuple([z.number().int().min(0), z.number().int().min(1)]);

export const PortfolioBlueprint = z.object({
  version: z.literal(1),
  name: z.string().regex(/^[a-z0-9-]{1,40}$/),
  /** True until the owner's reference portfolio is extracted (AUDIT.md §0, §3). */
  provisional: z.boolean(),
  note: z.string().max(400),
  sectionOrder: z.array(z.enum(PORTFOLIO_SECTIONS)).min(1),
  requiredSections: z.array(z.enum(PORTFOLIO_SECTIONS)),
  featured: z.object({ min: z.number().int().min(1), max: z.number().int().min(1).max(5) }),
  compact: z.object({ max: z.number().int().min(0).max(12) }),
  frame: z.array(z.enum(FRAME_FIELDS)).min(1),
  requiredFrame: z.array(z.enum(FRAME_FIELDS)).min(1),
  words: z.object({ roleLine: Range, valueProp: Range, positioning: Range, frameField: Range, oneLine: Range }),
  labels: z.record(z.string(), z.string().max(40)),
}).superRefine((value, ctx) => {
  if (new Set(value.sectionOrder).size !== value.sectionOrder.length) ctx.addIssue({ code: "custom", message: "sectionOrder repeats a section" });
  for (const section of value.requiredSections) if (!value.sectionOrder.includes(section)) ctx.addIssue({ code: "custom", message: `required section ${section} is not in sectionOrder` });
  for (const field of value.requiredFrame) if (!value.frame.includes(field)) ctx.addIssue({ code: "custom", message: `required frame field ${field} is not in frame` });
  if (value.featured.min > value.featured.max) ctx.addIssue({ code: "custom", message: "featured.min is above featured.max" });
});
export type PortfolioBlueprint = z.infer<typeof PortfolioBlueprint>;

const BLUEPRINTS: Record<string, PortfolioBlueprint> = {
  "case-study": PortfolioBlueprint.parse(caseStudy),
};

export const DEFAULT_BLUEPRINT = "case-study";

export function blueprintNames(): string[] {
  return Object.keys(BLUEPRINTS);
}

/** A bundled blueprint by name, or undefined. Names only, never paths. */
export function getBlueprint(name: string = DEFAULT_BLUEPRINT): PortfolioBlueprint | undefined {
  return Object.hasOwn(BLUEPRINTS, name) ? BLUEPRINTS[name] : undefined;
}

export function sectionLabel(blueprint: PortfolioBlueprint, key: string): string {
  return Object.hasOwn(blueprint.labels, key) ? blueprint.labels[key]! : key;
}
