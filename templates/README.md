# Templates

This folder holds document templates — the shipped Typst templates and any you register.

## Shipped Typst Templates

The project ships built-in Typst templates that compile against `design-system.typ` (shared tokens for fonts, colors, spacing):

### CV Templates (`cv/`)

| Template | Style | Description |
|:---------|:------|:------------|
| `banking` | Typst | Formal, conservative single-column wrapper. |
| `modern` | Typst | Modern ATS-first single column with literal contact text, plain skill labels, and reliable page breaks. |
| `academic` | Stub | Metadata only; hidden from available-template listings until `template.typ` exists. |
| `creative` | Stub | Metadata only; hidden from available-template listings until `template.typ` exists. |

### Cover Letter Templates (`cover/`)

| Template | Style | Description |
|:---------|:------|:------------|
| `classic` | Typst | Traditional formal cover letter with ragged-right body text. |
| `modern` | Typst | Semi-formal, direct opener. Matches the modern CV design system — same accent, fonts, clean sans-serif. |
| `casual` | Typst | Personality-forward, relaxed format for startup/creative roles. Shorter paragraphs, punchier structure, optional photo. |

### Portfolio Templates (`portfolio/`)

HTML portfolio templates used by `bun run portfolio` (profile → static HTML). These are TypeScript modules, not Typst:

| Template | Style | Description |
|:---------|:------|:------------|
| `minimal` | HTML | System-ui, monochrome ink-on-paper, generous whitespace. Light/dark themes. |
| `modern` | HTML | Inter + JetBrains Mono, OKLCH slate-indigo with amber accent, sharp 2px stance. Light/dark themes. |
| `terminal` | HTML | Monospace green-on-black retro CLI aesthetic, blinking cursor, box-drawing sections. Dark-only. |

## Your Own Templates

`/add-template` adds a Typst template next to the shipped ones: `cv/<name>/` or `cover/<name>/`, each with `template.typ` and `meta.json`. It must accept the same parameters as `modern`, because `jobsearch render` passes all of them. Select it with `--cv-template <name>` or `--cl-template <name>`. To change only colours or spacing on the CV, add a layout to `cv/modern` instead.

Templates hold no personal data, so they are safe to commit and share. LaTeX templates are not supported.
