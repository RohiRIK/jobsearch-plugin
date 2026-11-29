/**
 * Portfolio v2 render (AUDIT.md §4.5): a reviewed PortfolioDraft → one
 * self-contained HTML page (and, through src/portfolio-pdf.ts, a PDF).
 *
 * Skins are CSS only. The section order comes from the blueprint, filtered
 * to the sections the draft fills; an empty section is omitted, never printed
 * as a placeholder, and nothing describes the generator.
 *
 * Every value is escaped. Links pass safePortfolioHref (http, https and mailto
 * only) and the page carries a Content-Security-Policy with no script, no
 * network and no external resource, so the file is safe to open locally and
 * to print headless.
 */
import { esc, safePortfolioHref, STRICT_EMAIL } from "./portfolio-templates.js";
import { sectionLabel, type FrameField, type PortfolioBlueprint, type PortfolioSection } from "./portfolio-blueprint.js";
import { filledSections, type PortfolioDraft } from "./portfolio-draft.js";
import type { ContactLink } from "./portfolio-plan.js";
import type { Profile } from "./profile-schemas.js";

export interface PortfolioSkin {
  name: string;
  description: string;
  /** CSS custom properties and fonts only; the markup is shared. */
  vars: string;
  dark?: string;
}

const SANS = `Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
const MONO = `ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;

export const PORTFOLIO_SKINS: Record<string, PortfolioSkin> = {
  about: { name: "about", description: "Clean single column, neutral palette", vars: `--bg:#fff;--card:#fafafa;--ink:#18181b;--muted:#5f5f6b;--line:#e4e4e7;--accent:#2b59c3;--font:${SANS};--head:${SANS}`, dark: `--bg:#0f0f14;--card:#17171f;--ink:#ececf1;--muted:#a1a1ad;--line:#2a2a35;--accent:#8aa8ff` },
  showcase: { name: "showcase", description: "Case-study cards on a soft background", vars: `--bg:#f7f8fa;--card:#fff;--ink:#15202b;--muted:#5c6b7a;--line:#dfe5ec;--accent:#1a5276;--font:${SANS};--head:${SANS}`, dark: `--bg:#10151b;--card:#171e26;--ink:#e8eef4;--muted:#9fb0c0;--line:#2b3642;--accent:#6db3e2` },
  modern: { name: "modern", description: "Bold display headings, warm accent", vars: `--bg:#fffdf8;--card:#fff;--ink:#1c1917;--muted:#6b625a;--line:#ece4da;--accent:#c2410c;--font:${SANS};--head:Georgia, "Times New Roman", serif`, dark: `--bg:#141210;--card:#1d1a17;--ink:#f3eee8;--muted:#b3a89c;--line:#332d27;--accent:#fb923c` },
  minimal: { name: "minimal", description: "Typography only, no cards", vars: `--bg:#fff;--card:transparent;--ink:#111;--muted:#666;--line:#e5e5e5;--accent:#111;--font:${SANS};--head:${SANS}`, dark: `--bg:#0f0f0f;--card:transparent;--ink:#eee;--muted:#999;--line:#2a2a2a;--accent:#eee` },
  terminal: { name: "terminal", description: "Monospace, high contrast", vars: `--bg:#0d1117;--card:#161b22;--ink:#e6edf3;--muted:#8b949e;--line:#30363d;--accent:#3fb950;--font:${MONO};--head:${MONO}` },
};
export const DEFAULT_SKIN = "showcase";

const LANGUAGE_CODES: Record<string, string> = {
  english: "en", german: "de", deutsch: "de", danish: "da", dansk: "da", dutch: "nl", french: "fr", spanish: "es", italian: "it",
  portuguese: "pt", swedish: "sv", norwegian: "nb", finnish: "fi", polish: "pl", hebrew: "he", arabic: "ar",
};
const RTL = new Set(["he", "ar"]);

export interface RenderedPortfolio {
  html: string;
  rendered: PortfolioSection[];
  omitted: PortfolioSection[];
  /** Text a PDF of this page must still contain (portfolio-pdf preservation check). */
  requiredText: string[];
}


function contactHref(profile: Profile, link: ContactLink): string {
  const value = profile.identity[link];
  if (!value) return "";
  if (link === "email") return STRICT_EMAIL.test(value) ? safePortfolioHref(`mailto:${value}`) : "";
  return safePortfolioHref(value);
}

const LINK_LABEL: Record<ContactLink, string> = { email: "Email", linkedin: "LinkedIn", github: "GitHub", blog: "Website" };

function candidateName(profile: Profile): string {
  const id = profile.identity;
  return id.name ?? [id.firstName, id.lastName].filter(Boolean).join(" ");
}

export function renderPortfolio(input: { draft: PortfolioDraft; profile: Profile; blueprint: PortfolioBlueprint; skin?: string }): RenderedPortfolio {
  const { draft, profile, blueprint } = input;
  // Own keys only: "__proto__" or an unknown name falls back to the default skin,
  // never Object.prototype (which printed ":root{undefined}").
  const skin = (input.skin !== undefined && Object.hasOwn(PORTFOLIO_SKINS, input.skin) ? PORTFOLIO_SKINS[input.skin] : undefined) ?? PORTFOLIO_SKINS[DEFAULT_SKIN]!;
  const name = candidateName(profile);
  const projects = new Map((profile.projects ?? []).map((project) => [project.slug, project]));
  const label = (key: string) => sectionLabel(blueprint, key);
  const filled = filledSections(draft);
  const lang = LANGUAGE_CODES[draft.language.trim().toLowerCase()] ?? "en";
  const requiredText: string[] = [name, draft.hero.roleLine.text].filter(Boolean);
  // Every claim the page prints must survive into the PDF, not only headings.
  // Right-to-left prose does not round-trip through pdftotext line by line, so
  // an RTL page keeps the heading-only check.
  const prose = (...texts: string[]) => { if (!RTL.has(lang)) requiredText.push(...texts); };
  prose(draft.hero.valueProp.text);

  const links = draft.contact.links.map((link) => ({ link, href: contactHref(profile, link) })).filter((item) => item.href);
  const linkList = links.map(({ link, href }) => `<a href="${esc(href)}" rel="noopener noreferrer">${esc(link === "email" ? profile.identity.email! : LINK_LABEL[link])}</a>`).join("");

  const frameRows = (entry: PortfolioDraft["featured"][number]) => blueprint.frame
    .filter((field: FrameField) => entry[field])
    .map((field: FrameField) => `<dt>${esc(label(field))}</dt><dd>${esc(entry[field]!.text)}</dd>`)
    .join("");

  const sections: Record<PortfolioSection, () => string> = {
    hero: () => `<header class="hero"><h1>${esc(name)}</h1><p class="role">${esc(draft.hero.roleLine.text)}</p><p class="value">${esc(draft.hero.valueProp.text)}</p>${linkList ? `<nav aria-label="Contact">${linkList}</nav>` : ""}</header>`,
    positioning: () => (prose(draft.positioning!.text), `<section id="positioning"><h2>${esc(label("positioning"))}</h2><p>${esc(draft.positioning!.text)}</p></section>`),
    featured: () => `<section id="featured"><h2>${esc(label("featured"))}</h2>${draft.featured.map((entry) => {
      const project = projects.get(entry.slug);
      const title = project?.name ?? entry.slug;
      requiredText.push(title);
      prose(...blueprint.frame.flatMap((field: FrameField) => (entry[field] ? [entry[field]!.text] : [])));
      const href = safePortfolioHref(project?.link ?? "");
      const stack = (project?.stack ?? []).map((item) => `<span class="chip">${esc(item)}</span>`).join("");
      return `<article class="case"><div class="case-head"><h3>${href ? `<a href="${esc(href)}" rel="noopener noreferrer">${esc(title)}</a>` : esc(title)}</h3><span class="badge">${project?.kind === "work" ? "Client work" : "Personal project"}</span></div><dl>${frameRows(entry)}</dl>${stack ? `<div class="chips">${stack}</div>` : ""}</article>`;
    }).join("")}</section>`,
    capabilities: () => `<section id="capabilities"><h2>${esc(label("capabilities"))}</h2><div class="groups">${draft.capabilities.map((group) => {
      requiredText.push(group.group);
      prose(...group.items.map((item) => item.text));
      return `<div class="group"><h3>${esc(group.group)}</h3><ul>${group.items.map((item) => `<li>${esc(item.text)}</li>`).join("")}</ul></div>`;
    }).join("")}</div></section>`,
    experience: () => `<section id="experience"><h2>${esc(label("experience"))}</h2>${draft.experience.map((entry) => {
      const role = profile.experience?.[entry.sourceIndex];
      const dates = [role?.startDate, role?.endDate].filter(Boolean).join(" to ");
      prose(entry.oneLine.text);
      return `<article class="job"><h3>${esc([role?.title, role?.company].filter(Boolean).join(", "))}</h3>${dates ? `<p class="meta">${esc(dates)}</p>` : ""}<p>${esc(entry.oneLine.text)}</p></article>`;
    }).join("")}</section>`,
    more: () => `<section id="more"><h2>${esc(label("more"))}</h2><ul class="compact">${draft.compact.map((entry) => {
      const project = projects.get(entry.slug);
      const title = project?.name ?? entry.slug;
      const href = safePortfolioHref(project?.link ?? "");
      requiredText.push(title);
      prose(entry.oneLine.text);
      return `<li><strong>${href ? `<a href="${esc(href)}" rel="noopener noreferrer">${esc(title)}</a>` : esc(title)}</strong> ${esc(entry.oneLine.text)}</li>`;
    }).join("")}</ul></section>`,
    contact: () => (linkList ? `<section id="contact"><h2>${esc(label("contact"))}</h2><p class="links">${linkList}</p></section>` : ""),
  };

  const order = blueprint.sectionOrder.filter((section) => draft.sectionOrder.includes(section) && filled.has(section));
  const rendered: PortfolioSection[] = [];
  const body: string[] = [];
  for (const section of order) {
    const html = sections[section]();
    if (html) {
      rendered.push(section);
      body.push(html);
    }
  }
  const omitted = blueprint.sectionOrder.filter((section) => !rendered.includes(section));
  const title = [name, draft.hero.roleLine.text].filter(Boolean).join(", ");
  const html = `<!doctype html>
<html lang="${lang}"${RTL.has(lang) ? ` dir="rtl"` : ""}>
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'; form-action 'none'">
<meta name="referrer" content="no-referrer">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<style>
:root{${skin.vars}}
${skin.dark ? `@media (prefers-color-scheme: dark){:root{${skin.dark}}}` : ""}
*{box-sizing:border-box;margin:0}
body{background:var(--bg);color:var(--ink);font:16px/1.6 var(--font)}
main{max-width:980px;margin:auto;padding:clamp(1.5rem,5vw,4rem) 1.25rem 4rem}
h1,h2,h3{font-family:var(--head);line-height:1.2}
h1{font-size:clamp(2rem,5vw,3.2rem);letter-spacing:-.02em}
.hero{border-bottom:2px solid var(--accent);padding-bottom:1.5rem}
.role{font-size:1.2rem;color:var(--accent);margin-top:.4rem;font-weight:600}
.value{margin-top:.8rem;max-width:60ch;color:var(--ink)}
nav,.links{display:flex;gap:1rem;flex-wrap:wrap;margin-top:1rem}
a{color:var(--accent);text-decoration:none;font-weight:600}a:hover{text-decoration:underline}
h2{font-size:.8rem;text-transform:uppercase;letter-spacing:.14em;color:var(--muted);margin:2.6rem 0 1rem}
section>p{max-width:68ch}
.case,.group,.job{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:1.1rem 1.3rem;margin-bottom:1rem}
.case-head{display:flex;justify-content:space-between;gap:1rem;align-items:flex-start}
.badge{white-space:nowrap;font-size:.7rem;text-transform:uppercase;letter-spacing:.08em;color:var(--muted);border:1px solid var(--line);border-radius:999px;padding:.15rem .55rem}
dl{display:grid;grid-template-columns:max-content 1fr;gap:.45rem 1rem;margin-top:.8rem}
dt{font-weight:700;color:var(--muted);font-size:.85rem;text-transform:uppercase;letter-spacing:.06em;padding-top:.1rem}
dd{margin:0}
.chips{display:flex;gap:.4rem;flex-wrap:wrap;margin-top:.9rem}
.chip{font-size:.72rem;border:1px solid var(--line);border-radius:5px;padding:.12rem .45rem;color:var(--muted)}
.groups{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:1rem}
.group ul,.compact{padding-inline-start:1.1rem}.group li,.compact li{margin-top:.3rem}
.meta{color:var(--muted);font-size:.85rem}
@media (max-width:640px){dl{grid-template-columns:1fr}dt{padding-top:.4rem}}
@media print{.case,.group,.job{break-inside:avoid}.groups{display:block}}
</style>
</head>
<body><main>
${body.join("\n")}
</main></body></html>
`;
  return { html, rendered, omitted, requiredText: [...new Set(requiredText)] };
}
