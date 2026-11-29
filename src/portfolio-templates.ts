import { Profile } from "./profile-schemas.js";

// ── Shared types ─────────────────────────────────────

export interface Repo {
  name?: string;
  description?: string;
  url?: string;
  html_url?: string;
  language?: string;
  stars?: number;
  stargazers_count?: number;
}

export interface PortfolioData {
  profile: Profile;
  repos: Repo[];
  maxRepos: number;
}

export interface PortfolioTemplate {
  name: string;
  description: string;
  render(data: PortfolioData): { html: string; populated: string[]; placeholders: string[] };
}

// ── Helpers ─────────────────────────────────────

export function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
}

/**
 * One plain address: no query, fragment, path, percent-escape or whitespace, so
 * a mailto: cannot carry headers ("?bcc=", "%0d%0aBcc:") or a second address
 * (two addresses joined by a comma).
 */
export const STRICT_EMAIL = /^[^\s@?&#/\\%,;<>"]+@[^\s@?&#/\\%,;<>"]+\.[^\s@?&#/\\%,;<>"]+$/;

/** Preserve valid literal destinations, but never put executable/local schemes in HTML. */
export function safePortfolioHref(value: string): string {
  if (!/^(https?:\/\/|mailto:)/i.test(value) || /[\u0000-\u0020]/.test(value)) return "";
  // A mailto: must be exactly one strict address (Sam LOW-2, PR #20 @ d021489).
  if (/^mailto:/i.test(value) && !STRICT_EMAIL.test(value.slice("mailto:".length))) return "";
  try {
    const parsed = new URL(value);
    return ["https:", "http:", "mailto:"].includes(parsed.protocol) ? value : "";
  } catch { return ""; }
}

export function buildLinks(id: Profile["identity"]): { label: string; href: string }[] {
  const links: { label: string; href: string }[] = [];
  if (id.github) links.push({ label: "GitHub", href: id.github });
  if (id.linkedin) links.push({ label: "LinkedIn", href: id.linkedin });
  if (id.blog) links.push({ label: "Blog", href: id.blog });
  if (id.email) links.push({ label: "Email", href: `mailto:${id.email}` });
  return links.filter(link => safePortfolioHref(link.href));
}

export function sectionWrapper(
  name: string,
  hasData: boolean,
  body: string,
  placeholder: string,
  populated: string[],
  placeholders: string[]
): string {
  // An empty section is omitted, never printed as filler or a "run: ..." hint
  // (AUDIT.md §4.5, F13). Its name still goes to `placeholders`, which callers
  // read as "sections left out for lack of data".
  void placeholder;
  (hasData ? populated : placeholders).push(name);
  return hasData ? `<section><h2>${esc(name)}</h2>${body}</section>` : "";
}

// ── Template registry ────────────────────────────────

import { modernTemplate } from "../templates/portfolio/modern.js";
import { minimalTemplate } from "../templates/portfolio/minimal.js";
import { terminalTemplate } from "../templates/portfolio/terminal.js";
import { showcaseTemplate } from "../templates/portfolio/showcase.js";
import { aboutTemplate } from "../templates/portfolio/about.js";

export const TEMPLATES: Record<string, PortfolioTemplate> = {
  modern: modernTemplate,
  minimal: minimalTemplate,
  terminal: terminalTemplate,
  showcase: showcaseTemplate,
  about: aboutTemplate,
};

export const DEFAULT_TEMPLATE = "showcase";

export function getTemplate(name: string): PortfolioTemplate {
  return TEMPLATES[name] ?? TEMPLATES[DEFAULT_TEMPLATE];
}

export function listTemplates(): { name: string; description: string }[] {
  return Object.values(TEMPLATES).map((t) => ({ name: t.name, description: t.description }));
}
