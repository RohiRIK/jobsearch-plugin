# CV Templates and Tailoring Guide

<!-- SETUP: Profile statements and section ordering are personalized by running /setup -->

`jobsearch render` writes and compiles the CV from the draft JSON. This guide covers what to say and what to cut. The section rules come from `SectionRubrics.md`, and those rules win wherever this guide differs. Never invent a metric: a number appears only when the evidence has it; otherwise state the scope or the concrete result.

## Section-by-Section Tailoring

### Profile Statement / Elevator Pitch (Best Practice)
This is the most important section to customize. It appears right under the header.

Follow the Summary rubric in `SectionRubrics.md`: 2-3 sentences (40-65 words) that state the role identity with scope from evidence, one concrete proof tied to the posting's top requirement, and what the team gets. Focus on what the employer gains from hiring you.

**Profile statement references for your main role types** (tone references written by /setup from your own past statements; rewrite for each posting, never copy a number that the evidence does not contain):

<!-- SETUP: These are populated based on your background -->
**For [YOUR_PRIMARY_ROLE_TYPE] roles:**
> [YOUR_PROFILE_STATEMENT_TEMPLATE_1]

**For [YOUR_SECONDARY_ROLE_TYPE] roles:**
> [YOUR_PROFILE_STATEMENT_TEMPLATE_2]

### Core Competencies / Skills Section (Best Practice)
Follow the Skills rubric in `SectionRubrics.md`: group skills under the posting's capability areas (not your profile's categories), order them by how the posting ranks them, and include only skills a role or project line proves. A skill label on its own is not evidence.

### Education
- Always include your highest degrees
- For senior roles, keep education brief (dates and titles only)
- Include thesis topics when relevant to the target role

### Professional Experience
- Rewrite bullet points to emphasize aspects most relevant to the target role
- Use 4-6 bullets for most recent role, 3-4 for previous, 2-3 for older
- Each bullet follows the Experience rubric in `SectionRubrics.md`: problem or context, action (verb + object + method), then the result or the scope. Use a number only when the evidence contains it. Without one, state the scope ("across every client tenant") or the concrete result ("replaced manual GPO review with a scripted mapping"); never write a placeholder or an estimate.

### Handling Employment Gaps (Best Practice)
If there is a gap in your employment history:
- The gap should be explained matter-of-factly if needed
- Describe how professional development continued during the gap
- Frame as deliberate skill-building and career repositioning

### Publications
- Include Google Scholar link if applicable
- Select 3-4 most relevant publications (not always all of them)
- For non-academic roles, keep brief

### Honors and Awards
- Keep format brief, one line each

### References
- List 2-4 references with name, title, company, and contact
- End with: "More references are available upon request."
- **Do not attach reference letters** - employers typically contact references directly

## Fixing page problems

Look at every page of the compiled PDF. Change the draft or the layout, never the generated `.typ`.

- **Too many pages:** cut content (see "Relevance-weighted cutting"), or choose a denser layout. `jobsearch render ... --fit` reports which layouts fit.
- **Last page nearly empty:** restore the most relevant item that was cut, or use `--fit`. Never pad.

## ATS Parseability

Most employers run CVs through an ATS before a human sees them, and the ATS reads the PDF's embedded **text layer**, not the rendered page. `jobsearch gate` checks it with `pdftotext` from [Poppler](https://poppler.freedesktop.org/), which the shipping gate requires; `--allow-missing-ats` is an explicitly degraded local check and does not verify shipment readiness. To look yourself: `pdftotext -layout <file>.pdf -`.

What to check in the extraction:

- **Contact details as literal text.** The email address and phone number must appear as printed text. A detail carried only by an icon or a hyperlink is invisible to an ATS.
- **No garbled output.** `(cid:NNN)` markers or `�` characters mean a font is embedded without a Unicode mapping - an ATS sees the same garbage. This shows up with unusual fonts in custom templates.
- **Reading order.** The shipped templates are single-column, so extraction order matches visual order. Custom templates (via `/add-template`) with sidebars or multi-column layouts can interleave unrelated lines; if extraction order is scrambled, the user is trading ATS compatibility for looks and should be told.
- **Keyword coverage.** Match the posting's required/preferred terms against the extracted text, in the posting's language. Prefer the posting's exact term over a synonym when it is truthfully applicable - ATS matching is often literal. Never add a keyword the profile does not support.

## Page Budget

The market sets the page count (`jobsearch run markets show <code>`; two pages in most of Europe, one in the US). For two pages:

| Section | Max budget |
|---------|-----------|
| Profile statement | 2-3 sentences (40-65 words) |
| Skills | 3-5 groups, at most 6 items each |
| Most recent role | 4-5 bullets |
| Previous role | 2-3 bullets |
| Older roles | 2 bullets (1 line each) |
| Education | 2-3 entries |
| Publications | 2-3 entries |
| Awards | 3 entries, single line each |
| References | "Available upon request." (single line) |

**If in doubt, cut rather than squeeze.** Force-fitting content makes the CV look cramped.

## Relevance-weighted cutting (the right way to shrink a CV)

**Cut by signal, not by section.** Static priority lists ("remove oldest education first, then shorten the earliest role...") are wrong when a relevant "lower-priority" item is competing with an irrelevant "higher-priority" item. An older-role bullet that speaks directly to the posting is worth more than a recent-role bullet that does not.

For every candidate line, score three things:

1. **Relevance to THIS posting** — does the line hit a named tool, keyword, or stated responsibility in the job ad?
2. **Uniqueness** — is it the only place this claim appears, or is it duplicated elsewhere in the CV?
3. **Narrative load** — does the cover letter depend on it? If cutting the line would force you to rewrite a cover-letter paragraph, it is load-bearing.

Cut the lowest-total-score line first, regardless of which section it sits in.

### Practical order of cuts (easiest → last resort)

1. **Redundancy.** If an achievement appears in both Core Competencies AND a role bullet, the Core Competencies version is usually the cleaner cut (the experience bullet is more concrete evidence).
2. **Profile-statement fluff.** A sentence that just restates what Publications or Skills will show. ("Peer-reviewed publications on X..." is already a Publications entry — profile can claim it once and stop.)
3. **Low-relevance experience bullets.** A bullet about work that does not touch posting keywords, wherever it sits. This cuts across sections before touching the structural list.
4. **Low-relevance supporting content.** An older-role bullet that does not speak to the target role. A certification that does not touch the posting's stack. A language entry that can be condensed to one line.
5. **Low-relevance publications.** Keep 1-2 publications that best match the posting. Cut the rest before touching experience bullets.
6. **Last-resort structural cuts.** Oldest education entry, tightening an older role to 2 bullets, collapsing Certifications into a single line. These only happen if the relevance-weighted cuts above have already been exhausted.

### Pitfalls to avoid

- Do not mechanically cut from the bottom of a static section list without checking relevance. "Cut the oldest role first" is wrong if that role is literally about the skill the posting asks for.
- Do not cut the one concrete example the cover letter leans on. Relevance is measured against the cover letter you wrote, not just the job posting — interviewers will have read both.
- Do not cut to fit if the fit is borderline. Try a denser layout with `--fit` first; keep content cuts for genuine overflow.

## Recommended Section Order

The section order varies by role type:

**For technical / data science / ML roles:**
1. Profile statement / elevator pitch
2. Core competencies / Skills
3. Professional Experience (reverse chronological)
4. Education (reverse chronological)
5. Languages
6. Publications & Awards
7. References

**For domain-specific / specialist roles:**
1. Profile statement / elevator pitch
2. Core competencies / Skills
3. Education (reverse chronological) - credentials are a key qualifier
4. Professional Experience (reverse chronological)
5. Publications & Awards
6. References
