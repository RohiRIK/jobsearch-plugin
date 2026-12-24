---
description: Register a custom Typst CV or cover-letter template
argument-hint: "<template.typ path | --list>"
---

# /add-template - Register a Custom Typst Template

Register the user's own Typst template so `jobsearch render` can fill it. Templates live in the code tree (`templates/`), so this needs a source checkout: an installed plugin replaces its own `templates/` on every update. If `jobsearch status` does not report `workspace.resolvedFrom: "checkout"`, say so and stop.

LaTeX (`.tex`, `.cls`) is not supported. If that is what the user has, offer to rebuild the look in Typst from their PDF: colours, fonts, section order and spacing carry over, the source does not.

`$ARGUMENTS` may hold `--list`, a path to a `.typ` file, or nothing. With `--list`, print `name`, `style`, `formality` and `description` from each `templates/{cv,cover}/*/meta.json`, mark those without a `template.typ` as stubs, and stop.

## Step 1: Pick the smallest change that fits

Ask what the user wants to change, then choose:

| They want | Do this |
|---|---|
| Other colours, spacing or heading style on the CV | A new layout: a row in the `styles` table of `templates/cv/modern/template.typ` and an entry in `CV_LAYOUTS` (`src/cv-options.ts`). Chosen with `--layout <id>` |
| Their own cover letter design | A new folder under `templates/cover/<name>/`. Chosen with `--cl-template <name>` |
| A CV with a different structure | A new folder under `templates/cv/<name>/`, plus its name in `RENDERABLE_CV_TEMPLATES` (`src/cv-options.ts`). Chosen with `--cv-template <name>` |

Collect a short kebab-case name that no folder in `templates/` uses, the fonts (a system font must be installed on every machine that compiles it), the page limit, and any style rule to preserve.

## Step 2: Write the template

Create `template.typ` and `meta.json`, using the `modern` template of the same type as the reference.

- **The function contract is fixed.** A CV exports `cv-body(...)`, a cover letter exports `cover-letter(...)`, each with the same named parameters as `modern`. `render` passes every one of them, so a missing parameter fails the compile.
- Import `../../design-system.typ` and use its tokens and its `labels-for(lang)` headings. Honour `is-rtl` and `lang`; only then list `rtl_support` in `meta.json`.
- Keep one column and print the email and phone as literal text, or an ATS cannot read them. If the user insists on a sidebar, tell them what it costs.
- No personal data in either file.
- Fill in every `meta.json` field `modern` has. The template ranking reads them.

## Step 3: Prove it works

Mandatory: a template that never compiled fails in the middle of an application.

1. `bunx tsc --noEmit` and `bun test tests/`.
2. Render a draft the user already has with the new flag, then `jobsearch gate --file <source.typ> --verbose`. Without a draft, compile a scratch file under `data/scratch/` that calls the template with invented data.
3. Open the PDF and look at every page: overlap, missing fonts, cut text, page count.
4. For `rtl_support`, repeat with a Hebrew draft.
5. `bun run plugin:build`, because the plugin ships a copy of `templates/`.

## Step 4: Confirm

Report the files, the gate result, the page count and the exact flag that selects the template. The default stays `modern`; the flag is needed on each `render`.
