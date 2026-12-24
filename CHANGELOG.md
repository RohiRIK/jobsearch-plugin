# Changelog

## Unreleased

### Fixed
- **Hermes: the plugin uses your workspace.** `mcp.json` passes `JOB_SEARCH_HOME` on to the server. Hermes filters the environment, so without this the plugin used `~/.local/share/job-search` unless the server was also defined by hand in `config.yaml`.

### Removed
- **LaTeX documents.** Typst is the only document engine. Removed: the `lualatex`/`xelatex` build path, `cover.cls`, the example `.tex` CV, the bundled Lato and Raleway fonts, and the LaTeX instructions in the guides. `build` and `gate` refuse a `.tex` file with a clear message, and `sourceExt: "tex"` in `data/config.json` is ignored. **`/add-template` now registers Typst templates only**, and `--use` is replaced by the `--cv-template`, `--cl-template` and `--layout` flags of `render`. Reading an old LaTeX CV into the profile (`parse-cv`) still works.
- **The four Danish portal scrapers** (`jobindex`, `jobbank`, `jobdanmark`, `jobnet`) and their documentation. `--portals jobindex` is now a usage error that lists the portals available. Danish CV conventions, language detection and salary matching stay, and jobs already in `seen-jobs.json` with market `dk` still load.
- **The pre-2.0 MCP server** (`bun run mcp`, `scripts/mcp/server.ts`), kept for one release after `jobsearch mcp` replaced it. A host still registered to it will fail to start it: run `jobsearch hosts-doctor`, then `jobsearch hosts-install`.
- Dead code and assets, none of it reachable: the `pi` npm package (a π digits library, not the Pi agent), the broken `pipeline` package script, the unused build-pipeline settings, unused exports, four orphaned portal test helpers, two outdated build guides, a duplicate LaTeX class and an outdated variant, and 11 unused font files. The expired `bun run agent` alias is gone too: use `bun run jobsearch`.

### Fixed
- **A portal that returns nothing says so.** `scrape` reports how many jobs each portal `found`, lists empty portals with a warning and the date they last worked, and treats jobs without a readable title and URL as an error. A site redesign used to look like "0 new jobs".
- **Another web page can no longer use the local API.** Without `API_KEY`, requests from another origin or addressed to another host name get 403. `ALLOWED_HOSTS` allows more names.
- **Importing no longer wipes a curated profile.** `profile:merge` and the new `bun run profile --update` add missing identity fields, roles, degrees and skills to the existing profile and keep everything else; a source that disagrees is listed in `kept`. The old rebuild-from-sources behaviour, which dropped projects, certifications and preferences, needs `--replace`. Every merge makes a backup first.
- **A scaffolded profile is not reported as ready.** `profile:check`, `jobsearch status`, scoring and rendering refuse while an identity field still holds the example's value, so `candidate@example.com` cannot reach a CV.
- **Hebrew applications work end to end.** File and folder names keep letters of any script, so two Hebrew companies no longer share one path. A Hebrew draft renders right to left (the templates' RTL switch had no effect, and the renderer never set it) with Hebrew section titles, salutation and dates; email and phone stay left to right. The ATS section-order check reads the Hebrew headings. **Paths change for names with accents:** `Müller` was `Mller`, so an existing application for such a company is looked up under the new name.
- **README claims match the code.** It says what `review` cannot catch, and no longer lists Jobnet and Jobdanmark as scraped portals.
- **Dependabot uses the `bun` ecosystem** and covers the portal CLIs. The npm ecosystem cannot update `bun.lock`, so every npm run failed.
- **Docker:** the scraper service ran a path that does not exist and the image lacked the portal CLIs. More personal files are excluded from the build context.
- **"No remote work" is no longer read as remote.** Work arrangement moved to `src/work-arrangement.ts`: a denied "remote" or "hybrid" (English and Hebrew) does not count as an offer, and neither does "remote access" or "remote teams". Office days are also read when the week is left out ("5 days in the office", "fully on-site", "5 ימים במשרד"), so the office-day deal-breaker applies.
- **The ATS phone check needs a phone number.** It accepted any eight digits, spaces or dashes, so a CV with no phone passed on a year range or on column spacing.
- **Bold accent-coloured text is not a rule.** The layout gate reported a text/rule collision for a line of bold blue text.
- **Application ids are unique and work for any script.** Ids were company + date, so a second role at the same company on the same day was dropped while the first was reported as created; it now gets a `-2` suffix. Hebrew company names are transliterated (other scripts fall back to a hash) instead of producing `app_YYYYMMDD_`, an id that broke every listing. Opening a tracker repairs ids of that shape. Adding the same company, role and date again is reported as already tracked; `POST /api/applications` answers 409 for it.
- **`data-backup` no longer archives an empty tracker.** It copied `tracker.db` without its write-ahead log, so rows written while another process had the tracker open were missing while the command reported success. It now archives a `VACUUM INTO` snapshot, as `data-migrate` already did.
- **A damaged state file is never treated as empty.** `seen-jobs.json`, `outcomes.json` and `reasoning.json` used to be read as "no data" when they could not be parsed, and the next write replaced them. Commands now stop with `BAD_STATE` and leave the file alone. Writes go through a temp file and a rename; scrape and `alerts mark` hold a lock, so parallel runs keep each other's jobs; a scrape in which every portal failed writes nothing.
- **`data/outcomes.json` is git-ignored** (companies and rejection reasons).
- **Opening the tracker waits for a lock** instead of occasionally failing: the busy timeout is set before switching to WAL.

### Changed
- **`submissionReady` needs a passing critique and your approval.** `render` writes a `_CLAIMS.md` sheet with every statement next to the profile lines it rests on, and the new `jobsearch approve --company --role --yes` records that you confirmed them. The gate shows both steps as `critic` and `approval`. A new render always starts unapproved. The gate's exit code does not change: an open step is reported, not failed.
- **The gate knows whether a document is the reviewed one.** `render` writes a hash on the first line of each source, and the new `review` gate fails when the source changed afterwards. A document that did not come from `render` (LaTeX, `cover-letter`) can still pass the gate but is no longer reported as `submissionReady`. Documents rendered by an earlier version need one `render --force`.
- **`review` now compares a claim with its evidence, not only the evidence ID.** New errors on version 2 drafts: `EVIDENCE_FROM_OTHER_ROLE`, `TERM_NOT_IN_EVIDENCE`, `SKILL_NOT_IN_PROFILE`, `CREDENTIAL_NOT_IN_PROFILE`, `SENIORITY_NOT_IN_EVIDENCE`, `NUMBER_OUT_OF_CONTEXT`, `CLAIM_UNRELATED` and `CLAIM_IN_FREE_TEXT`; `UNSUPPORTED_NUMBER` also reads figures written in words and the posting's figures stated as your own. `WEAK_SUPPORT` and `TERM_NOT_IN_CITED_LINE` are warnings. A draft that passed before may now fail. The twelve fabrications from the December 2026 audit, all of which used to pass, are kept as `tests/claim-truth.test.ts`.
- **One source of truth for jobs and applications.** The `scrape`, `/rank`, `upskill` and `outcome` instructions read and wrote `job_scraper/seen_jobs.json` and `job_search_tracker.csv`, while the CLI used `data/seen-jobs.json` and SQLite, so `/rank` could not see what `jobsearch scrape` found. They now go through the CLI: `alerts` gains `add`, `list --all` and `mark --status ranked --score --verdict`; `tracker-status` gains `--note`; `tracker-list` gains `--verbose`. The header-only CSV is gone; `bun run migrate-csv` still imports an old one.
- **`scrape` skips roles already in the tracker**, as its description said it did.
- **JD requirements are ranked by the posting, not the vocabulary.** `summarize` now returns `requirements[]` (`term`, `rank`, `weight`, `section`, `required`, `generic`, `position`, `quote`), and `requiredSkills` / `niceToHaveSkills` follow that rank: section first (title > requirements > responsibilities > other text > nice-to-have), then position in the ad. Broad terms such as "cloud" and "security" get half weight. The application plan's `mustProve[0]` and role thesis therefore name the posting's top supported requirement instead of whichever term came first in the vocabulary list. A term that only appears inside a longer one ("Defender for Endpoint") is no longer a second requirement, and spellings in one alias group ("Entra ID (Azure AD)") collapse to one. Parsed JSON without `requirements` still validates.
- **Identity and Microsoft security vocabulary:** Entra ID, Entra ID Governance, identity governance, Conditional Access, PIM / Privileged Identity Management, IAM, Zero Trust, Sentinel, KQL, Defender (XDR, for Endpoint, Identity, Cloud, Office 365), EDR, XDR, Purview, DLP, Microsoft Graph / Graph API, MCP. New alias groups: PIM, Defender XDR ⇔ Defender, Microsoft Graph ⇔ Graph API, DLP.
- **Missed nice-to-haves are gaps.** `score` returns `niceGaps` (lower severity than `gaps`: no score penalty). The plan keeps them out of `mustProve`, lists them in `openGaps` after must-have gaps, and adds `gapDetails` with a `must-have` / `nice-to-have` severity. The brief carries `niceGaps`, and review's `GAP_AS_CLAIM` covers them. `triage` shows them under `fit.niceGaps`.
- **PowerShell satisfies a "scripting" requirement** (one way: a profile that only says "scripting" does not prove PowerShell). Score evidence reports it as `matchType: "implied"`.
- **Banned phrases now block review.** `src/banned-phrases.ts` replaces the 10-entry `ROBOTIC_PHRASES` warning list with 45 entries: the original 10 (with "cutting-edge environment" broadened to "cutting-edge") plus the AUDIT.md §4.2 list (results-driven, passionate, dynamic, detail-oriented, team player, strong background in, extensive experience, various, cutting-edge, robust, seamless, leverage as a verb, spearheaded, utilized, responsible for, helped, worked on, involved in, tasked with, end-to-end solutions, security posture without an object, and more). `reviewApplicationDraft` reports each hit as an error, `BANNED_PHRASE`, with the field path and a rewrite hint, so `pass` is false. The old `ROBOTIC_PHRASE` warning code is gone. Matching is whole-word, takes hyphen or space, and is scoped so technical uses still pass ("dynamic groups", "end-to-end encryption", "end to end" as scope, "security posture of the client tenants", "motivated by audit findings"). The writer prompt lists the banned phrases. New warning: `REPEATED_LEAD_VERB` when more than two bullets start with the same verb.
- **Requirement → evidence matrix.** `prepare` returns `brief.evidenceMatrix` (new `src/evidence-matrix.ts`): each ranked posting requirement (`requirement`, `rank`, `weight`, `section`, `required`, `quote`) with the profile lines that prove it, strongest first (`direct-work` > `work-project` > `personal-project` > `credential` > `skill-label-only`), and a `status` of `proven`, `label-only` (only a saved skill label) or `gap` (no profile evidence). Identity lines never count as evidence. The plan's `evidencePriorities` now list each evidence ID once: the role header, then the specific responsibility/achievement lines the matrix ties to requirements, each with the requirements it proves (AUDIT.md F8; previously the role was repeated once per matched skill). The role thesis leads with up to three top requirements that direct work proves. A requirement that profile evidence proves is no longer an open gap just because no skill label names it.
- **Section rubrics and writer prompt v2.** New `src/section-rubrics.ts` and `job-search/skills/cv/SectionRubrics.md` define headline, summary (tailored value proposition), skills (grouped by the posting's capability areas, each item tied to work evidence, no self-citing), experience (problem, action, result or scope) and projects. The prompt injects the rubrics and the matrix, states the no-invented-metrics rule, and asks for draft contract `"version": 2`, where `cv.skills` is `[{ group, items: [{ text, evidenceIds }] }]` (1-5 groups, at most 6 items each, at most 24 in total) and the renderer prints the draft's groups in order. Version 1 drafts still review and render.
- **Review: never invent metrics.** New error `PLACEHOLDER_METRIC` for metric slots (`X%`, `N users`, `$X`, `[metric]`, `TBD`) in any field. `UNSUPPORTED_NUMBER` now matches whole numbers with their magnitude, so an invented "40" no longer passes because the evidence says "140", "10M" does not pass against "10k", and grouped numbers ("1,200,000") and identifiers ("ISO27001", "v2.3.1") that match the evidence still pass. A CV claim's numbers must come from profile evidence; citing `job:posting` cannot supply one (the cover letter may still quote the employer). `PLACEHOLDER_METRIC` also catches lowercase `x%`, `X-fold`, `TBC` and `#%`. New v2 error `LABEL_ONLY_CLAIM`: a specific requirement backed only by a saved skill label may not appear in the CV, and the plan keeps such requirements out of `mustProve`. New v2 errors: `SKILL_SELF_CITED` (a skill citing only its own `profile:skill` label; a warning on v1 drafts), `SUMMARY_WITHOUT_PROOF`, `BULLET_WITHOUT_WORK_EVIDENCE`. New warnings: `SUMMARY_TOOL_LIST`, `HEADLINE_KEYWORD_LIST`, `HEADLINE_COPIED`, `BULLET_LENGTH`, `BULLET_TOOL_LIST`, `DUPLICATE_PRIORITY`.
- **Legacy CV guide cleaned.** `05-cv-templates.md` is marked as the legacy LaTeX path, defers to `SectionRubrics.md`, and drops the "Reduced processing time by X%" example and the contradictory summary and skills lengths. `03-writing-style.md` and the `cv` skill point to the rubrics.
- **Self-critique loop.** `jobsearch review` (and the MCP `review_application_draft` tool) now returns `critique` with `required: true`, the rubric critic's `prompt` (draft, cited evidence, section rubrics, failure patterns, a JSON output contract; `<` escaped so data cannot close a tag), the criteria to score per section, and `next`. Pass the critic's JSON back with `--critique <file> --round <n>` (MCP: `critique_json`, `round`). A criterion under 4 or a named failure pattern adds a `CRITIC_SECTION_FAILED` error and `next.action: "regenerate"` with only the failing sections and their hints; deterministic errors do the same before the critic runs; after 2 rounds `next.action` is `"report"` (show the user, do not ship silently). A malformed or incomplete critique is `CRITIQUE_INVALID` and asks for the critic again. The critic can only add failures. New `src/critique.ts`, `src/failure-patterns.ts` and `job-search/skills/cv/FailurePatterns.md` (F1-F13 with synthetic examples; the real anonymised passages are still pending). `agents/reviewer.md` is now the JSON rubric critic, and its stale "AI tooling is named as Claude Code" rule is replaced by the SKILL.md rule (name tools only as the evidence does). `cv/SKILL.md` step 5 wires it in before render. The critique must echo `critique.draftDigest` (SHA-256 of the parsed draft JSON plus the brief's company, role, language, market and evidence lines), so a stale critique of another draft or posting is `CRITIQUE_INVALID`. The digest is an integrity/freshness binding only, not proof that the critic ran and not a security control. A round that is not a whole number counts as the last round (reports, never regenerates). The critic is advisory unless `render` gets `--critique <file> --round <n>` too; then render writes only when `next.action` is `"ship"` (`critique.enforcedByRender: false` says so in the envelope).
- **New review checks.** `RAW_PARAPHRASE`: a bullet whose word trigrams are 70% or more in its cited responsibility line or the posting, or a summary copying the posting. `FIRST_BULLET_OFF_THESIS`: the first bullet of the first role neither cites nor names `mustProve[0]` although that role has a matrix line for it. Both are errors for contract v2 and warnings for v1. `ADJECTIVE_STACK` (warning): three or more adjectives before a noun. `CONTRACT_DOWNGRADE` (error): a v1 draft against a v2 brief, so neither a writer nor a critic hint can opt out of the v2 rules. Number support keeps a glued `+` (`+40%` is not backed by `-40%` evidence) and the sign before a bare point (`-.5%`), and a typed `+-20%` keeps its minus. `RAW_PARAPHRASE` indexes the duty lines once, and a bullet that copies a duty it cites is flagged even when it also cites an achievement containing that duty.
- **Number check, carried from #18 (still fail closed).** Each evidence line is read once per review (identifier sets and non-ASCII digit folding), so 200 KB evidence shapes that took 2-7 s now take well under a second. Space- and apostrophe-grouped thousands (`1 200 000`, `1'000`) are one figure; `90 %` keeps its %; digit-led names in evidence (`2FA`, `5G`, `3D`, `2024Q3`) no longer back figures; `90%` no longer backs `90 teams`; a signed claim (`-40%`) needs a signed figure; `x86`/`x64` leave the identifier allowlist (they can be multipliers) and `E2E`, `O365`, `B2B`, `B2C`, `AES256`, `K3s`, `P1`/`P2`, `L1`-`L3`, `Tier1`-`Tier3` join it.
- **Disclosure phrasing, carried from #18.** "Your team gets a Kubernetes expert." is a claim; so is a disclosure clause that goes on to "I run"/"I manage", a back-reference with a claim word ("experience with it", "proficient in it"), and a back-reference reached through a chain of "it" sentences.
- **Portfolio v2: one targeted portfolio per application (AUDIT.md §4.5, F13, F14).**
  - **Commands.** `jobsearch run portfolio prepare | review | render`; `portfolio` in `TOOL_MAP` accepts the new flags.
  - **Prepare** returns a brief:
    - the evidence ledger, including every publishable project;
    - the bundled `case-study` blueprint (`templates/portfolio/blueprints/case-study.json`, provisional until the owner's reference portfolio is extracted): hero → positioning → 2-3 featured case studies → capabilities → experience → more work → contact, with a problem / approach / execution / outcome / role frame;
    - the projects to feature: work that fits the posting first, then personal;
    - the restricted and unreviewed projects it excluded;
    - the writer prompt.
  - **Review** (`src/portfolio-draft.ts`) applies the claim, number (profile evidence only), banned-phrase and placeholder-metric checks to every field. New errors:
    - frame and order: `FRAME_INCOMPLETE`, `FRAME_NOT_GROUNDED`, `NARRATIVE_ORDER`, `SECTION_MISSING`;
    - projects: `UNAPPROVED_SOURCE`, `UNKNOWN_PROJECT`, `DUPLICATE_PROJECT`, `FEATURED_COUNT` (a warning when the profile has fewer publishable projects);
    - copy: `PLACEHOLDER_TEXT`, `TOOL_BRANDING`, `GAP_AS_CLAIM`, `SKILL_SELF_CITED`;
    - references: `UNKNOWN_EXPERIENCE`, `EXPERIENCE_NOT_GROUNDED`, `UNKNOWN_CONTACT`.
  - **Critique.** The portfolio side of the rubric critic (`src/portfolio-critique.ts`) uses the CV loop's contract:
    - patterns F9-F13;
    - a `draftDigest` bound to the draft and brief, which is an integrity/freshness binding only;
    - fail-closed `CRITIQUE_INVALID`, also for a pattern id outside F9-F13;
    - `regenerate` for the failing sections only, and `report` after 2 rounds.
  - **Render** writes one self-contained `<Name>_<Company>_<Role>_Portfolio.html` (or a verified `.pdf` through the existing Chromium/Poppler export) in the application folder.
    - Skins (`about`, `showcase`, `modern`, `minimal`, `terminal`) are CSS only, and the blueprint sets the order.
    - Empty sections are omitted.
    - Every value is escaped, links are limited to http, https and mailto, and the page has a no-script Content-Security-Policy.
    - Render refuses to overwrite without `--force` or to replace an input. With `--critique` it writes only on `ship`; without it the critic is advisory, as for the CV.
    - Render refuses a symlink at `--out`, dangling or not, even with `--force`. The page is built in a private directory beside the output and then moved into place in one step: a rename with `--force`, otherwise a link that fails if anything appeared meanwhile. A failed HTML write is `WRITE_FAILED`, not `PDF_EXPORT_FAILED`; the legacy command reports it the same way.
    - A `mailto:` link, in v2 or the legacy templates, must be exactly one plain address. A query, a percent-escape (such as `%0d%0a`), a second address or a bare `mailto:` drops the link.
    - An unknown skin name, including `__proto__`, falls back to the default skin.
    - The PDF check requires every printed claim, not only the headings. Right-to-left pages keep the headings-only check, and capability groups print in one column.
    - A project that conflicts with the posting's domain no longer makes `FEATURED_COUNT` an error.
  - **Never used:** staged GitHub repositories.
- **Legacy portfolio: no placeholders or generator branding.** `jobsearch portfolio` without a command omits empty sections; their names are still listed under `sections.placeholders`. It no longer prints "No skills recorded yet: run: bun run profile" or a "Generated by ai-job-search portfolio generator" footer.
- **Number check: `±` is its own sign.** `±20%` is backed only by `±20%`, never by `20%` or `-20%` (Sam, PR #19 INFO-1). A typed `+-20%` or `+/-20%` is the same `±20%`, so plain or minus `20%` still does not back it. `∓20%` is backed only by `∓20%`.
- **Critics fail closed on a criterion nobody asked for.** A score for an unknown criterion id is `CRITIQUE_INVALID`, in both the CV critic and the portfolio critic.
- **The language name is escaped in writer prompts**, for the CV and the portfolio: one line with `<` escaped.
- **The legacy `about` template** lists an omitted "Open source" section under `sections.placeholders`.
- **The personal-data scanner's allow-list entries match the whole value**, so a placeholder can no longer exempt a longer real address or URL. The 555 exemption now covers only North American (+1) numbers.
- **Evals.** New plugin eval case `portfolio-frame-complete` (`llm` grader on the featured case study's frame, F13; it may not render). Also new: plugin eval cases `cv-summary-not-generic` and `skills-grouped-by-jd` (model-run, `llm` graders built on the failure patterns); deterministic golden negatives in `tests/self-critique.test.ts`.

## 2.6.0 - 2026-11-15

### Added
- A distinct `modern-airy` CV layout with structural section/divider spacing and readable supporting text, preserving supplied education, certifications and selected projects.
- A self-contained `about` portfolio template with consistent purple outline icons, separate professional/personal projects and explicit credentials.
- `jobsearch portfolio --format html|pdf`: confirmed writes through the CLI/MCP command table. PDF export uses a dedicated sandboxed Chromium profile, disables document scripts and remote resource loads, verifies required profile text and blank pages with Poppler, and atomically retains the previous output on failure. Every final page still requires visual inspection.
- A maintained `DocumentPreservation.md` CV workflow covering approved revision decisions, profile safety, renderer-level link policies, evidence-backed wording and accepted upload formats.

### Fixed
- Application rendering exposes `--project-links on|off` through the public CLI and MCP contract; suppressing links leaves stored URLs unchanged. Cover letters honor the explicit header-link selection used by the CV.
- Profile regeneration refuses an existing master without `--replace`, creates unique immutable recovery snapshots before replacement, and never overwrites the first `.backup` recovery anchor. Regression coverage keeps an absent office-day limit unknown instead of inventing zero.
- Approved modern-airy font sizes are verified in compiled PDF text rather than merely checking token declarations; existing layout margins and historical project-spacing coverage remain intact. Paragraph spacing is conditional on a compatible Typst version, retaining the legacy compiler fallback.
- The showcase portfolio no longer omits education/certifications or silently truncates experience to three responsibilities.
- Portfolio generation excludes explicitly restricted/unreviewed projects consistently across templates without modifying the source profile.

## 2.5.0 - 2026-11-13

### Added
- **OpenClaw native package.** `job-search/openclaw.plugin.json` (id `jobsearch`) declares the skills and the `job-search` stdio MCP server; `package.json` is now `@rohirik/jobsearch` with `openclaw.compat.pluginApi`, `openclaw.build.openclawVersion` and an entry (`openclaw-entry.js`) that imports and registers nothing, so OpenClaw installs it as a native plugin instead of the Claude bundle. `clawhub package validate` passes with no findings. Not published.
- **"Before you install" disclosure** in the plugin README: job-board fetches, shell tools, the opt-in Typst download, `@napi-rs/canvas`, the checkout-only local REST API, the workspace location and the opt-in local usage log.

### Changed
- **The local usage log is now opt-in.** `data/state/agent-calls.jsonl` is written only when `JOB_SEARCH_TELEMETRY=1`; unset or any other value writes nothing (previously on unless `=0`). Unknown commands are logged as `<unknown>` instead of the raw text, and the `manage` Audit workflow handles a missing log.
- **`scan-personal-data` fails closed:** an error or empty output from `git ls-files` / `git rev-list` now exits 2 instead of reporting a clean scan of nothing.
- **Hermes and OpenClaw name: `jobsearch`.** The Hermes catalog key `job-search` belongs to an unrelated plugin, so the portable `plugin.json` name is now `jobsearch`. The Claude Code id stays `job-search@rohirik` (Claude Code keys installs by `plugin@marketplace`; renaming breaks existing installs), and the MCP server keeps the name `job-search`, so tool names and `hosts-install` registrations are unchanged. `plugin:check` now asserts each host's expected name instead of one shared name, and `plugin:release` bumps `openclaw.plugin.json` too.

### Fixed
- **`tools-install` verifies the Typst download.** The release archive is checked against a SHA-256 pinned per platform before it is unpacked; a mismatch installs nothing, and a version without pins is refused before any download.
- **Document polish (RohiRIK/jobsearch-plugin#18, source #13).** Skill values share one column with tested row clearance, CV dates no longer invent month precision, approved portraits compile with a separate workspace and code root, cover letters carry the underlined website link, standalone production tags are dropped without losing scope restrictions, and both PDFs keep the profile's website and LinkedIn link annotations. CI installs Poppler so the PDF geometry and link tests run instead of skipping.

## 2.4.3 - 2026-10-04

- The outcome skill's `reason log` example now passes the required `--confidence`;
  copied as written it exited 1 with `NO_CONFIDENCE`. A docs test asserts every
  `reason log` example carries it.
- Two tests assumed the workspace is the checkout and failed with
  `JOB_SEARCH_HOME` set elsewhere: one passed a workspace-relative `--file`, the
  other imported a template by an absolute path that only resolves when the Typst
  root is the code root. The product was unaffected.

## 2.4.2 - 2026-10-04

### Fixed
- **Every delegated tool rejects an unknown flag.** In 2.4.1 only the tools that parsed their own flags strictly did. `jobsearch run markets --x` exited 0 with a normal result, and 20 of the 23 tools dropped or misreported an unknown flag. Each tool now declares its flags in the tool table, and the tools entry rejects anything else before the tool runs: `{"error","code":"BAD_ARGS","hint"}` on stderr, empty stdout, exit 2. A value that starts with `--` is passed as `--flag=value` (RohiRIK/jobsearch-plugin#17).
- **Usage errors exit 2.** Tools that reported `BAD_ARGS` or `BAD_CMD` and exited 1 (`application`, `select-template` and others) now exit 2, as the contract documents (RohiRIK/jobsearch-plugin#17).
- **The `outcome` skill lost observations.** It ran `reason log --note`, a flag the tool never had and silently ignored. It now passes `--finding`. A test checks that every `jobsearch run <tool> --flag` in the plugin docs is a declared flag.

## 2.4.1 - 2026-10-03

### Fixed
- **Project spacing matches 2.3.0 again.** Splitting the project block in 2.4.0 also cut about 10pt between a project's title, description and highlights, so identical content came out about 95pt shorter. That made an executive CV that passed final-page density in 2.3.0 fail in 2.4.0. The 2.3.0 spacing is restored to within 1pt, and a paired test renders the same content with the 2.3.0 code and the current code (RohiRIK/jobsearch-plugin#15).
- **Non-final page slack is 17%**, the measured height of the smallest unit that cannot split with that spacing: section heading, entry title and a three-line paragraph. It was 15% in 2.4.0 and 12% before (RohiRIK/jobsearch-plugin#15).
- **An unsupported flag on a delegated tool is a JSON error.** `jobsearch run <tool>` with a flag the tool does not accept printed a Bun `TypeError` and stack trace. It now writes `{"error", "code": "BAD_ARGS", "hint"}` to stderr and exits 2, for every tool in both a checkout and an installed plugin (RohiRIK/jobsearch-plugin#16).

## 2.4.0 - 2026-10-03

Findings from the owner-confirmed end-to-end run (9 cells, Typst 0.13.1).

### Fixed
- **Page 1 no longer ends early before a project.** A project was one unbreakable block (title, description and every highlight), so it jumped to page 2 and left 15-19% of page 1 empty. That failed `layout:density` on 6 of 9 cells, across all layouts. Only the heading and title are now kept with the description; highlights break normally. A non-final page may end up to 15% early, the size of the smallest unit that cannot split.
- **`layout:density` says which page and why.** "underfilled final page" was printed for page 1 too. A page that ends early now reports that a block moved to the next page, with a layout hint instead of advice to change the content.
- **ATS section order reads headings, not prose.** The word "experience" in the summary was taken for the Experience heading and failed a correctly ordered CV. Headings must now be a line of their own. The CV is checked against the order its source declares, so a custom `sectionOrder` and the `project-first` layout no longer fail.
- **GCP and AWS match their long names.** A profile with "Google Cloud Platform" left a posting's "GCP" as a gap, and review then rejected the abbreviation.

### Added
- **`EMPLOYER_UNCONFIRMED` review error.** A project may appear as a bullet under a role only when its `engagementId` names that role. Client cases with no confirmed employer were rendered under the current employer. Project evidence now states "Employer: ..." or "Employer: not confirmed".
- **`interests` in the profile**, printed as the CV's last line; `render --interests omit` leaves them out.
- **`profile:check` warnings** for project domains the matcher does not know (such a project is never selected) and for an `engagementId` that matches no role.

### Changed
- `workPreferences.maxOfficeDaysPerWeek` is optional, so work authorization can be recorded first. An explicit on-site office-day count then goes to `review`.

## 2.3.0 - 2026-10-02

### Added
- **`render --fit`.** When the chosen CV layout leaves the last page nearly empty or breaks the market's page budget, render compiles the other layouts on the same content and reports which fit, densest first, with page counts. It never switches layout; the agent shows the list and re-renders only with the layout the user picks. The density hint and the `cv` skill point to it (RohiRIK/jobsearch-plugin#7).

## 2.2.0 - 2026-10-02

### Added
- **`links` shipping gate.** Every clickable link in a CV or letter must be a well-formed http(s) URL that the profile owns (identity or project links). A stale or invented link now fails instead of shipping unseen (RohiRIK/jobsearch-plugin#8).

### Fixed
- **Declared honest gaps no longer license claims.** The cover-letter gap check is per sentence. A declared gap still allows disclosure ("I have not used Terraform yet", "Docker Swarm rather than Kubernetes"), but an affirmative first-person sentence about it ("I have run Terraform in production for years") fails `GAP_AS_CLAIM` (RohiRIK/jobsearch-plugin#13).
- **Danish postings are recognised as Danish.** Detection now decides the language family first, then among Danish, Norwegian and Swedish by words that differ. "du" and "et" no longer count for French (RohiRIK/jobsearch-plugin#14).
- **No silent language guess.** When a posting gives no reliable language signal in a market with several working languages, `render` asks for an explicit `--language` instead of treating the market default as the posting's language (RohiRIK/jobsearch-plugin#14).
- **Market detection matches whole words.** "bern" inside "Kubernetes" made any Kubernetes posting Swiss; "basel" (baseline) and "roma" (aroma) misfired the same way. Unicode-aware boundaries also fix "Malmö".
- `render` checks the CV template before the language, so `BAD_TEMPLATE` is reported first.

## 2.1.0 - 2026-10-02

### Added
- `jobsearch tools-install --tool typst` installs a pinned Typst release (0.13.1) into `<workspace>/data/tools/bin`, which binary resolution searches, so documents can be built without a hand-made PATH entry or a global install (RohiRIK/jobsearch-plugin#9).
- `hosts-doctor` reports which MCP server each host will start (`current`, `legacy`, `other` or `none`), lists legacy servers registered under any name, and says how to replace them (RohiRIK/jobsearch-plugin#10).
- `render --links linkedin,github,blog` chooses the profile links on the CV. The default is every link the profile has, including GitHub, which was never printed before. Render reports what it included and what it omitted (RohiRIK/jobsearch-plugin#8).

### Changed
- The brief's default language is the posting's: a stated working language first, then the language the posting is written in, then the market default. An English posting in Denmark is now briefed in English (RohiRIK/jobsearch-plugin#8).
- `render` refuses a draft whose language differs from the posting's until `--language` confirms it (`LANGUAGE_CHOICE_REQUIRED`), and reports the profile's languages with the decision (RohiRIK/jobsearch-plugin#8).

### Fixed
- **The company/role gate finds what render wrote.** It now takes the name from the same profile render uses, and finds the newest dated folder holding the documents. Before, a workspace without `data/config.json` failed `exists` (RohiRIK/jobsearch-plugin#11).
- **The application plan never tells the writer to prove a gap.** `mustProve` and the role thesis use only requirements the evidence supports; unsupported ones move to `openGaps` (RohiRIK/jobsearch-plugin#12).
- **Natural salutations.** `review` rejects a recipient that names the company or role (`UNNATURAL_SALUTATION`), such as "Dear Acme — Engineer" (RohiRIK/jobsearch-plugin#8).
- **Actionable density hint.** An underfilled CV page now names the denser layouts and the market's lower page budget. The orphan sweep covers every layout (RohiRIK/jobsearch-plugin#7).
- **Orphaned section headings.** A heading now travels in one unbreakable block with its first entry, and a role's title row with its first bullet. The templates relied on `block(sticky:)`, which needs Typst 0.12+, while the npm `typst` fallback is 0.10. In the pilot CVs that fallback left "Certifications" alone at the foot of page 1.
- **`strategy.sectionOrder` is honoured** (RohiRIK/jobsearch-plugin#5). The renderer passes it to the template. A section the order leaves out is appended, never dropped, and `project-first` places projects under the summary.
- **Every CV layout renders differently** (RohiRIK/jobsearch-plugin#4). Five of the ten layout ids used to produce the default page. Each id now has its own style row, and its description says what it actually changes. `render` refuses CV templates it cannot fill (banking) with `BAD_TEMPLATE`.
- **`GAP_AS_CLAIM` no longer rejects employer requirements** (RohiRIK/jobsearch-plugin#6). A cover-letter sentence that only attributes a requirement to the employer ("Your posting asks for…") is no longer read as a claim; one that also speaks in the first person still is.
- **Missing toolchain gets an install hint** (RohiRIK/jobsearch-plugin#3). When Typst, a TeX engine or `@napi-rs/canvas` is missing, the gate now says to install it, instead of "fix the source errors" or "shorten or wrap the affected field".
- **Hermes MCP entry matched by value** (RohiRIK/jobsearch-plugin#1). An entry written by `hermes config set` (unquoted command, block-list args) is recognised as already installed. An inline `mcp_servers` is refused rather than given a second key.
- **Host tests are hermetic** (RohiRIK/jobsearch-plugin#2). `JOB_SEARCH_BIN_PATH` replaces the binary search in tests, so an installed `openclaw` or `pi` no longer changes the results.
- An education field that repeats the degree title is no longer printed as a second line.

## 2.0.0 - 2026-10-01

### Added
- **Self-contained `job-search` plugin for every host.** `jobsearch` agent CLI (`src/jobsearch/`): `status`, `triage`, `rank`, `prepare`, `review`, `render`, `gate`, `scrape`, `followups`, `interview-prep`, `tracker-*`, `data-where|backup|migrate`, `hosts-list|doctor|install|uninstall`, `mcp`, and `run <tool>` for 22 single-purpose tools. One JSON envelope per call, semantic exit codes, `--help-json`, `--fields`, `--yes`/`--dry-run` on every write.
- Bundled toolchain in `job-search/dist/` (1.05 MB, no native files) plus templates, so a marketplace install needs only Bun. `plugin:build`, `plugin:check` (in `bun run gates`), `plugin:sync-skills`, `plugin:release`.
- Generated MCP server (`jobsearch mcp`): 7 tools / 4.6 KB of schema instead of 15 / 12.1 KB; Hermes `mcp.json` and Claude `.mcp.json` inside the plugin; Claude `userConfig.data_dir`.
- `manage` skill (Health, Hosts, Data, Audit, Extend, Release) and the synced skill factory (`create-skill`, `create-cli-agent`, `create-plugin` from RohiRIK/skills, pinned in `skill-sync.json`).
- Claude Code marketplace `rohirik` at the repository root; tool-less `reviewer` agent.
- `src/paths.ts`: code root vs workspace (`JOB_SEARCH_HOME` → checkout → `~/.local/share/job-search`); host installs and data migration never touch personal data.
- Hermes installation now supports explicit `--profile <name>` scoping with dry-run output; the default remains global and profile names are never stored in the plugin.
- A pinned, license-reviewed upstream CV template catalog with an explicit adapter/gate contract; no third-party source or personal profile is bundled into the plugin.
- Avatar-capable external template candidates identified for review: Brilliant CV (Apache-2.0), modern-typst-resume (Unlicense), Typst-CV-Resume (MIT), and modern-cv (license review required). They are reference candidates, not copied source.
- Template-aware avatar policy: layouts advertise whether they have an avatar slot, and the renderer only inserts an approved photo for layouts that support one; the showcase follows the same rule.
- A default `showcase` portfolio template that acts as a project warehouse: approved client work and personal projects are separated, with outcomes, domains, stack, links, and optional images.
- Market-gated optional CV photos and a redesigned modern CV/cover layout with grouped skills, a header subtitle, literal language metadata, and a conventional cover-letter subject line.
- A `layout:density` shipping gate that rejects technically safe but visibly underfilled final pages.
- All workflow skills now declare an agent-first contract: the agent runs the CLI internally and asks the user only for missing facts or approvals.
- A committed placeholder `data/profile.json.example` plus `profile:scaffold` and `profile:check` commands, so a fresh clone can create a validated, gitignored profile without fabricating personal data.
- Portable `job-search/` package support for Hermes Agent, Claude Code, OpenClaw, and Pi using the same canonical init, research, CV, and outcome skills.
- An explicit application plan now ranks professional experience, work projects, personal projects, and supporting evidence before the host LLM writes prose.
- Project disclosure states and explicit `projects approve|restrict <slug>` controls keep unreviewed or restricted work out of applications.
- Normalized job ingestion now records canonical URLs, stable content hashes, provenance, refresh dates, and available descriptions for deduplication.

### Changed
- `.claude/skills` and `.claude/commands` moved into the plugin; Claude Code commands are now `/job-search:<name>`. Portal scrapers are no longer model-visible skills (`USAGE.md`), only `jobsearch scrape` sources.
- Root `.mcp.json` removed (the plugin registers MCP); `opencode.json` runs the launcher. `.agents/install/hermes.sh` and `openclaw.sh` are thin wrappers around `jobsearch hosts-install` (one release).
- The raster layout check loads `@napi-rs/canvas` lazily; a missing module fails the gate with a reason.
- Pi can load the workflow as a local package, and the integration guide now documents setup and validation for all supported hosts.
- CV page gates now use the selected market profile instead of a global two-page requirement.
- Interview preparation consumes the same application plan and evidence priorities as the CV instead of relying on a generic talking-point list.
- Outcome recording now resolves company, role, channel, template, and cover-letter state from the tracker row.

### Fixed
- A bundled build resolved templates to a non-existent directory and returned `templates.cv: null` silently; missing templates are now an `unavailable` error.
- The Hermes installer could append a second `mcp_servers:` key to an existing config; the new installer merges into the existing block.
- Document filenames now derive from the active profile identity instead of the global naming config, and `reevaluate --profile` rejects a filename/content identity mismatch.
- Market CV page budgets no longer apply to one-page cover letters; the preview gallery now renders every page of multi-page layouts.

## 2026-07-18 — Evidence-grounded applications and document redesign

### Added
- Provider-neutral `application prepare|review|render` CLI for one evidence-linked CV and cover-letter contract, with strict JSON output, deterministic grounding checks, Typst rendering, and overwrite protection.
- MCP `prepare_application` and `review_application_draft` read-only tools plus the user-invoked `tailor_application` host-LLM prompt.
- Cold rendering regression tests that compile representative CV/cover-letter sources, query the rendered Typst structure, and exercise a real two-page CV.

### Changed
- Rebuilt the modern CV as a polished ATS-first single-column layout with literal contact text, plain skill labels, reliable fallback fonts, and breakable long experience sections.
- Reworked deterministic cover-letter prose to use actual responsibilities/achievements, removed unsupported outcome/scale claims, fixed latest-role selection, and corrected Typst string escaping.
- Slimmed `/apply` into an adapter for the shared cross-agent workflow; the canonical skill now routes evidence preparation, LLM drafting, review, rendering, visual inspection, and reevaluation.
- Reevaluation now fails closed when ATS extraction is unavailable; `--allow-missing-ats` is explicitly non-shipping degraded mode.

### Fixed
- Modern CV profile text no longer renders as literal Typst source, and experience bullets no longer disappear because of a shadowed type name.
- Classic and modern cover letters use ragged-right text to avoid rivers and forced mid-word breaks.
- Template listings hide metadata-only CV stubs, and ATS verification scans grouped application output recursively.
- Removed two tracked personal application sources that violated the repository privacy rule.

### Verified
- Strict TypeScript, full Bun suite, Typst CV/cover compilation, compiled-content queries, and page-by-page PNG inspection.

## 2026-07-17 — Strict mode, template expansion, code hardening

### Added
- **TypeScript strict mode** enabled (`tsconfig.json`: `strict: true`); `typescript` added as a devDependency to fix CI.
- **3 new Typst templates**: `templates/cv/modern` (two-column sidebar CV), `templates/cover/modern` (semi-formal cover), `templates/cover/casual` (personality-forward cover). All compile clean against `design-system.typ`.
- **Portfolio templates module** (`src/portfolio-templates.ts`): shared render helpers extracted from `scripts/generate/portfolio.ts`. Three templates added: `minimal` (system-ui mono), `modern` (Inter/JetBrains Mono OKLCH), `terminal` (green-on-black retro CLI). All support light/dark themes.
- **Tracker.database getter**: public read-only accessor for `Tracker.db`, replacing private-field hacks in callers.
- **SQL injection prevention** in `Tracker.update()`: column names validated against an `ALLOWED_COLUMNS` allowlist before interpolation.

### Changed
- Cover letter generator (`scripts/generate/cover-letter.ts`): skills now grouped by profile category with natural English prose (`summariseSkills()`); bullet templates varied (no longer monotonous "X — proven, current, and ready"); cleaner paragraph structure.
- Pipeline fit-score threshold bumped from 70 to 75 in `scripts/pipeline/cli.ts`.
- All stale `tools/` → `scripts/` path references fixed across `build/cli.ts`, `pipeline/cli.ts`, `match/score-job.ts`, `profile/reason.ts`, and `verify-ats.ts`.
- `pdftotext` invocation now uses `--` separator to prevent option injection.

### Removed
- Dead `cmdPipeline` function from `scripts/build/cli.ts` (dry-run stub, no callers).
- Empty `job_scraper/` directory.

### Fixed
- 6 strict-mode type errors across the codebase (new `strict: true` baseline).

### Verified
- `bunx tsc --noEmit` — strict-mode clean.
- `bun test tests/` — 93/93 tests passing.

## 2026-07-12 — Web dashboard redesign

### Changed
- Redesigned the web dashboard (`scripts/api/public/index.html`) with a deliberate design system: Inter + JetBrains Mono type pairing (mono tabular data), an OKLCH slate-indigo token ladder with a single amber accent, a sharp 2px/hairline stance, and restrained motion (one entrance stagger + hover feedback, collapsed under `prefers-reduced-motion`). Full light + dark themes. Same API wiring and data flow — verified served 200 with tokens intact.

## 2026-07-12 — Grouped application output

### Changed
- Generated CVs and cover letters now land in one folder per application: `assets/applications/<Company>/<YYYY-MM-DD>/`, named `<Name>_<Company>_<Role>_<CV|CL>`. `src/naming.ts` owns the layout (new `applicationDir` + grouped path builders, generation-date default); a recursive `walkDocuments` powers the naming lint and pipeline-docs scanners. The `/apply` skill, reevaluation gate, `naming check`, CLAUDE.md, and AGENTS.md all follow the new layout; `assets/applications/` is gitignored.

## 2026-07-12 — Hardening + developer experience

### Added
- **`bun run doctor`** — checks the toolchain (bun, typst, latex, pdftotext, pdfinfo), reports which document features work on this machine, and gives install hints for anything missing.
- Resilient fetch (15s timeout + one retry on 5xx/429 + shared User-Agent) in the 4 API scrapers.
- `pipeline scrape` summary now lists per-portal counts and an `errored` array, so a silent portal failure (e.g. jobbank's 403) is visible in the output.
- Regression tests for all the E2E fixes: `resolve-bin` PATH resolution, `readStdin`, followup default subcommand, reevaluate `.tex` handling, and `getPageCount` against committed 1-/2-page PDF fixtures. Suite 65 → 80.

### Fixed
- **MCP-harness concurrency flake**: the test contended with other processes on the shared `data/tracker.db`. Tracker now honors a `TRACKER_DB` env override; the harness uses a throwaway temp DB. Verified 5 consecutive green runs.

### Committed E2E fixes (from the overnight report)
- Snap-safe external-binary resolution (`src/resolve-bin.ts`) for typst/pdftotext/pdfinfo/latex; `getPageCount` prefers `pdfinfo` with a latin1 raw-scan fallback.
- `src/stdin.ts` reads `process.stdin` (snap blocks `Bun.stdin`'s `/dev/stdin`).
- followup defaults to `pending`; reevaluate accepts `.tex`; jobbank 403 error explains the edge-level block; MCP test spawns `process.execPath`.

## 2026-07-11 — Improvement loop (document quality, agents, scrapers)

### Added
- **Naming convention enforced**: outputs named `<Name>_<Company>_<Role>_<CV|CL>` via `src/naming.ts`; `bun run naming check|show` lints and prints correct names.
- **Reevaluation gate**: `bun run reevaluate` — compile freshness, exact page counts (CV=2, CL=1), ATS text layer, naming; exit 1 with fix hints until green. Mandatory in `/apply`; verdicts recorded with document versions (additive DB migration).
- **4 new scrapers** (public APIs/RSS only): Remote OK, Remotive, We Work Remotely (remote/US), Arbeitnow (EU) — 12 portals total; pipeline scrape now fetches portals concurrently.
- **5 new MCP tools** (13 total): select_template, market_snapshot, list_alerts, draft_cover_letter (read-only), interview_prep; all descriptions carry when-to-use guidance.
- **MCP stdio test harness** (real client, confirm-gate asserted), generator + quality-tool unit tests — suite now 65.
- `bun run trajectory` (skill-demand trends over market snapshots), `bun run portfolio` (profile → static HTML with honest placeholders), richer weekly report (market snapshot, unreviewed alerts, reevaluation verdicts).
- Per-agent install files under `.agents/install/`; persona quickstarts + troubleshooting in README; AGENTS.md carries naming/reevaluation rules.

### Fixed
- `verify-ats.ts` ran `main()` on import (broke importers); naming config lookup broken by the data/→src/ move (name prefix silently dropped); sqlite `busy_timeout` so concurrent tracker access waits; cover-letter generator no longer runs the scoring pipeline twice.

## 2026-07-11 — Repo restructure (multi-folder layout)

### Changed
- `tools/` → `scripts/` (CLI entrypoints); code extracted from `data/` → `src/` (`schemas`, `profile-schemas`, `tracker`, `naming`) — `data/` is now pure runtime data.
- `cv/` → `assets/cv/`, `cover_letters/` → `assets/cover_letters/` (fonts included); `documents/` → `docs/personal/` (personal-archive gitignore rules preserved).
- All references updated: package.json scripts, imports, tsconfig include, Dockerfile, `.dockerignore`, `.mcp.json`, `opencode.json`, installer, `.claude` skills/commands, CLAUDE.md, README, docs. Hermes + OpenClaw live configs re-pointed and re-probed (8 tools each).
- `migrate-csv` script restored (`scripts/migrate-csv.ts`) — root `job_search_tracker.csv` exists; earlier "moot" call was wrong.

### Verified
- tsc clean over `src/`+`scripts/`+`tests/` (tsconfig now also typechecks tests), 41/41 tests, all CLI smokes, cover letter compiles from `assets/`, `pipeline:docs` 2/2, Docker image builds and containerized API returns 200s.

## 2026-07-10 — Production push

### Added
- **CV Template Intelligence** (`scripts/match/template-engine.ts`, `scripts/select-template.ts` rewrite): weighted multi-factor scoring (sector, formality, market/RTL, role fit, seniority fit, profile fit) with per-factor rationale, confidence levels, and stub-availability guards. Wired into `pipeline full`.
- **Cover letter generator** (`scripts/generate/cover-letter.ts`): heuristic draft from profile + posting, compiles to PDF via typst.
- **Email template generator** (`scripts/generate/email.ts`): follow-up, thank-you, withdraw, referral — pulls context from the tracker by application id.
- **Interview prep engine** (`scripts/jobs/interview-prep.ts`): technical/behavioral questions, talking points, honest gap strategies.
- **Job alert monitor** (`scripts/jobs/alerts.ts`): list unreviewed scraped jobs, mark evaluated/skipped/expired.
- **Market intelligence** (`scripts/jobs/market.ts`): demand snapshot (skills, companies, locations, fit) with dated history saves.
- **CI**: GitHub Actions — `bun install --frozen-lockfile` → `tsc --noEmit` → `bun test` on push/PR.
- 16 unit tests for the template engine (suite: 41).

### Changed
- API server hardened: timing-safe API-key comparison, 200 KB request cap on `/api/score`, `X-Content-Type-Options: nosniff`.
- `.gitignore` covers personal pipeline data (`data/profile.json`, `data/reasoning.json`, `data/seen-jobs.json`, staging, reports, market, tracker WAL); `bun.lock` now tracked for reproducible CI/Docker builds.
- `SKILL_TERMS` exported from `scripts/jobs/summarize.ts` for reuse.

### Removed
- Dead `migrate-csv` package script (no CSV history exists — R7 closed).

### Verified
- Drushim + JobMaster scraper CLIs return live results (R9).
- 41/41 tests, clean typecheck, API auth flows exercised live.
- Docker: image builds, containerized API smoke-tested (200s). Fixed container bind — server now honors `HOST` env (0.0.0.0 in Docker, loopback default locally).
- Hermes Agent v0.18.2 + OpenClaw 2026.6.11 installed and wired to the MCP server — both probe-verified discovering all 8 tools. CI verified green on GitHub (2 runs).

## 2026-07-10 — Fable audit/features/integration run (earlier)
- Profile pipeline schema fixes, `GITHUB_TOKEN` support, security fixes (prototype pollution, URL encoding).
- Phase-1 features: JD summarizer, match scorer, dashboard, follow-up scheduler, document version tracker.
- Pipeline orchestrator (6 commands, resumable state), REST API + web dashboard, MCP server (8 tools, confirm-gated writes), Docker files, 25-test suite.
- Reports (now under docs/): AUDIT-REPORT, AUDIT-RECOMMENDATIONS, FEATURE-ASSESSMENT, FEATURE-IMPLEMENTATION, INTEGRATION-REPORT, AGENTS-INTEGRATION.

## Earlier
- Typst template design system; document generation & data pipeline overhaul; profile fetcher with reasoning feedback loop. See git history.
