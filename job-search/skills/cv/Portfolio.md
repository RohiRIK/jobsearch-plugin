# Targeted portfolio (one per application)

A portfolio here is a case-study page for one posting, not a profile dump
(failure pattern F13). It comes in two formats, HTML and PDF, and is built in
the same steps as the CV: prepare, draft, review, critique, then render.

```bash
jobsearch run portfolio prepare --company "<Company>" --role "<Role>" --job <workspace>/data/jd/<company>.txt
jobsearch run portfolio review  --draft portfolio.json --job <workspace>/data/jd/<company>.txt
jobsearch run portfolio review  --draft portfolio.json --job <posting> --critique portfolio-critique.json --round <n>
jobsearch run portfolio render  --draft portfolio.json --job <posting> --critique portfolio-critique.json --round <n> [--format pdf] [--template <skin>]
```

1. **Prepare** prints the brief, which:
   - follows the `case-study` blueprint (hero, positioning, 2-3 featured case studies, capabilities, experience, more work, contact);
   - holds the evidence ledger;
   - lists the projects to feature (work that fits the posting first, then personal), and the ones excluded because they are restricted or unreviewed;
   - includes the prompt.

   It writes nothing. Send `prompt` to the writer and save its strict JSON as `portfolio.json`.
2. **Review**:
   - Every claim cites profile evidence.
   - Numbers come only from the cited profile lines, never from the posting.
   - Each featured case study has a problem, an approach and an outcome, and cites its own `profile:project:<slug>`. If not: `FRAME_INCOMPLETE` / `FRAME_NOT_GROUNDED`.
   - Sections follow the blueprint order (`NARRATIVE_ORDER`).
   - Only publishable projects appear (`UNAPPROVED_SOURCE`).
   - Gaps, skill-label-only capabilities, placeholders, generator branding and banned phrases fail.
   - An outcome without a number states the scope or concrete result the evidence gives. Never invent a metric to fill the slot.
3. **Critique**:
   - Hand `critique.prompt` to the `reviewer` agent and save its JSON. It scores hero, positioning, featured, capabilities, experience and more, against failure patterns F9-F13.
   - Re-run review with `--critique` and `--round`.
   - Follow `critique.next.action` exactly as for the CV (see SKILL.md step 5):
     - `regenerate`: rewrite only the named sections;
     - `critique`: ask again;
     - `report`: show the user;
     - `ship`: render.
   - The critique must echo `critique.draftDigest`. That is an integrity/freshness binding only: it is not proof the critic ran, and it is not a security control.
4. **Render**:
   - Writes `<Name>_<Company>_<Role>_Portfolio.html`, or `.pdf` with `--format pdf`, next to the CV in `assets/applications/<Company>/<Date>/`.
   - Pass `--force` to overwrite. `--out` may not replace an input.
   - With `--critique`, render writes only when the critique says `ship`. Without it, the critic is advisory, as for the CV.
   - Skins (`about`, `showcase`, `modern`, `minimal`, `terminal`) change CSS only; the blueprint owns the order.
   - Empty sections are omitted.
   - The page has no script and carries a Content-Security-Policy.
   - PDF needs Chromium/Chrome and Poppler. Inspect every PDF page before sending it.

Staged GitHub repositories are never used. `jobsearch portfolio` without a
command is still the legacy profile page; it now omits empty sections instead
of printing placeholders.

The `case-study` blueprint is provisional until the owner's reference portfolio
is extracted (AUDIT.md §3).
