/**
 * `portfolio prepare | review | render` (AUDIT.md §4.5): one targeted
 * portfolio per application, drafted by an LLM from a brief and checked
 * before anything is written. `jobsearch run portfolio <command>` reaches it
 * from an installed plugin; plain `portfolio` without a command is the legacy
 * profile-to-HTML generator.
 */
import { constants, copyFileSync, existsSync, linkSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync, type Stats } from "node:fs";
import { dirname, extname, join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { Profile } from "../../src/profile-schemas.js";
import { WORKSPACE as ROOT } from "../../src/paths.js";
import { readStdin } from "../../src/stdin.js";
import { applicationDir, documentNameSlug, loadConfig, profileDocumentName } from "../../src/naming.js";
import { blueprintNames, DEFAULT_BLUEPRINT } from "../../src/portfolio-blueprint.js";
import { buildPortfolioBrief, type PortfolioBrief } from "../../src/portfolio-plan.js";
import { PortfolioDraft, reviewPortfolioDraft } from "../../src/portfolio-draft.js";
import { critiquePortfolio } from "../../src/portfolio-critique.js";
import { DEFAULT_SKIN, PORTFOLIO_SKINS, renderPortfolio } from "../../src/portfolio-render.js";
import { exportPortfolioPdf, type PortfolioPdfReceipt } from "../../src/portfolio-pdf.js";

const DEFAULT_PROFILE = join(ROOT, "data", "profile.json");

export const PORTFOLIO_V2_HELP = `portfolio prepare | review | render: one targeted portfolio per application

USAGE
  portfolio prepare --company <name> --role <title> --job <file|-> [--blueprint case-study]
  portfolio review  --draft <file|-> --job <file> [--critique <file> --round <n>]
  portfolio render  --draft <file|-> --job <file> [--template <skin>] [--format html|pdf]
                    [--critique <file> --round <n>] [--out <path>] [--date YYYY-MM-DD] [--force]

COMMANDS
  prepare  The brief as JSON: evidence ledger, blueprint, the approved projects to
           feature, and a prompt for the LLM of your choice. Writes nothing.
  review   Checks the PortfolioDraft: evidence, numbers, banned phrases, placeholders,
           FRAME_INCOMPLETE, NARRATIVE_ORDER, UNAPPROVED_SOURCE. Returns critique.prompt for
           the rubric critic and, with --critique, critique.next. Exit 1 unless it passes.
  render   Reviews again, then writes one self-contained HTML page, or a verified PDF
           (needs Chromium/Chrome and Poppler). With --critique it writes only when
           critique.next.action is ship; without it the critic is advisory.

OPTIONS
  --blueprint <name>   ${blueprintNames().join(", ")} (default ${DEFAULT_BLUEPRINT})
  --template <skin>    ${Object.keys(PORTFOLIO_SKINS).join(", ")} (default ${DEFAULT_SKIN}); CSS only
  --out <path>         Default: <applications>/<Company>/<Date>/<Name>_<Company>_<Role>_Portfolio.<html|pdf>
  --language, --market, --profile, --company, --role as for application

Staged GitHub repositories are never used; only projects that are not restricted
or unreviewed can appear. Output: one JSON document on stdout. Exit 0/1.
`;

function error(message: string, code: string, details?: unknown): number {
  process.stderr.write(JSON.stringify({ error: message, code, ...(details === undefined ? {} : { details }) }) + "\n");
  return 1;
}

async function readInput(path: string, label: string): Promise<string> {
  if (path === "-") return readStdin();
  const absolute = resolve(process.cwd(), path);
  if (!existsSync(absolute)) throw new Error(`${label} not found: ${absolute}`);
  return readFileSync(absolute, "utf-8");
}

/** lstat without following a link; undefined when nothing is there (a dangling link is something). */
function lstatOrNothing(path: string): Stats | undefined {
  try {
    return lstatSync(path);
  } catch (cause) {
    // ENOTDIR: a parent is a file, so nothing can be there; the write then fails as WRITE_FAILED.
    const code = (cause as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") return undefined;
    throw cause;
  }
}

export class OutputExists extends Error {}

/**
 * Move a finished file from `temp` (same directory) to `dest` without
 * following a link at `dest` and without a check-then-write race (Sam LOW-1,
 * PR #20 @ d021489). With `force`, rename(2) replaces whatever is at `dest`,
 * a link included, and never writes through it. Without it, link(2) fails if
 * anything appeared at `dest` since the check; where hard links are not
 * supported, an O_EXCL copy does the same.
 */
export function placeOutput(temp: string, dest: string, force: boolean): void {
  if (force) return renameSync(temp, dest);
  try {
    linkSync(temp, dest);
  } catch (cause) {
    const code = (cause as NodeJS.ErrnoException).code;
    if (code === "EEXIST") throw new OutputExists();
    if (code !== "EPERM" && code !== "ENOTSUP" && code !== "EOPNOTSUPP" && code !== "EXDEV") throw cause;
    try {
      copyFileSync(temp, dest, constants.COPYFILE_EXCL);
    } catch (copyCause) {
      if ((copyCause as NodeJS.ErrnoException).code === "EEXIST") throw new OutputExists();
      throw copyCause;
    }
  }
}

function sameFile(a: string, b: string): boolean {
  if (resolve(a) === resolve(b)) return true;
  if (!existsSync(a) || !existsSync(b)) return false;
  const sa = statSync(a), sb = statSync(b);
  return sa.dev === sb.dev && sa.ino === sb.ino;
}

interface Values {
  company?: string; role?: string; job?: string; draft?: string; critique?: string; round?: string;
  profile?: string; language?: string; market?: string; blueprint?: string; template?: string;
  format?: string; out?: string; date?: string; force?: boolean; help?: boolean;
}

export async function portfolioV2(argv: string[]): Promise<number> {
  let parsed: ReturnType<typeof parseArgs>;
  try {
    parsed = parseArgs({
      args: argv,
      options: {
        company: { type: "string" }, role: { type: "string" }, job: { type: "string" }, draft: { type: "string" },
        critique: { type: "string" }, round: { type: "string" }, profile: { type: "string" }, language: { type: "string" },
        market: { type: "string" }, blueprint: { type: "string" }, template: { type: "string", short: "t" },
        format: { type: "string" }, out: { type: "string" }, date: { type: "string" },
        force: { type: "boolean", default: false }, help: { type: "boolean", short: "h", default: false },
      },
      strict: true,
      allowPositionals: true,
    });
  } catch (cause) {
    return error(cause instanceof Error ? cause.message : String(cause), "BAD_ARGS");
  }
  const values = parsed.values as Values;
  const [command, ...extra] = parsed.positionals;
  if (values.help) {
    process.stdout.write(PORTFOLIO_V2_HELP);
    return 0;
  }
  if (extra.length) return error(`unexpected positional arguments: ${extra.join(" ")}`, "BAD_ARGS");
  if (values.round !== undefined && !/^[0-2]$/.test(values.round)) return error("--round must be 0, 1 or 2", "BAD_ROUND");
  if (values.date !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(values.date)) return error("--date must be YYYY-MM-DD", "BAD_DATE");
  if (values.format !== undefined && values.format !== "html" && values.format !== "pdf") return error("--format must be html or pdf", "BAD_FORMAT");
  if (values.template !== undefined && !Object.hasOwn(PORTFOLIO_SKINS, values.template)) return error(`unknown portfolio skin '${values.template}'`, "BAD_TEMPLATE", { available: Object.keys(PORTFOLIO_SKINS) });
  if (values.blueprint !== undefined && !blueprintNames().includes(values.blueprint)) return error(`unknown portfolio blueprint '${values.blueprint}'`, "BAD_BLUEPRINT", { available: blueprintNames() });

  const profilePath = resolve(process.cwd(), values.profile ?? DEFAULT_PROFILE);
  if (!existsSync(profilePath)) return error(`profile not found: ${profilePath}. Run: bun run profile`, "NO_PROFILE");
  let profile: Profile;
  try {
    profile = Profile.parse(JSON.parse(readFileSync(profilePath, "utf-8")));
  } catch (cause) {
    return error("profile failed validation", "BAD_PROFILE", cause instanceof Error ? cause.message : String(cause));
  }

  try {
    if (command === "prepare") return await prepare(values, profile);
    if (command === "review") return await review(values, profile);
    if (command === "render") return await render(values, profile, profilePath);
  } catch (cause) {
    return error(cause instanceof Error ? cause.message : String(cause), "PORTFOLIO_FAILED");
  }
  return error(`unknown command: ${command}`, "BAD_COMMAND");
}

async function prepare(values: Values, profile: Profile): Promise<number> {
  if (!values.company || !values.role || !values.job) return error("prepare requires --company, --role and --job", "BAD_ARGS");
  const posting = await readInput(values.job, "job posting");
  if (!posting.trim()) return error("job posting is empty", "EMPTY_JOB");
  const brief = buildPortfolioBrief({ profile, posting, company: values.company, role: values.role, language: values.language, market: values.market, blueprint: values.blueprint });
  process.stdout.write(JSON.stringify(brief, null, 2) + "\n");
  return 0;
}

async function loadDraftAndBrief(values: Values, profile: Profile): Promise<{ raw: unknown; brief: PortfolioBrief }> {
  if (!values.draft || !values.job) throw new Error("review/render require --draft and --job");
  if ([values.draft, values.job, values.critique].filter((value) => value === "-").length > 1) throw new Error("only one of --draft, --job and --critique can read stdin");
  const raw = JSON.parse(await readInput(values.draft, "draft")) as Record<string, unknown>;
  const posting = await readInput(values.job, "job posting");
  const str = (value: unknown) => (typeof value === "string" ? value : undefined);
  const brief = buildPortfolioBrief({
    profile,
    posting,
    company: values.company ?? str(raw?.company) ?? "",
    role: values.role ?? str(raw?.role) ?? "",
    language: values.language ?? str(raw?.language),
    market: values.market,
    blueprint: values.blueprint,
  });
  return { raw, brief };
}

async function readCritique(values: Values): Promise<unknown> {
  if (values.critique === undefined) return undefined;
  try {
    return JSON.parse(await readInput(values.critique, "critique"));
  } catch (cause) {
    // Unparseable critic output fails closed below as CRITIQUE_INVALID.
    if (cause instanceof SyntaxError) return null;
    throw cause;
  }
}

async function review(values: Values, profile: Profile): Promise<number> {
  const { raw, brief } = await loadDraftAndBrief(values, profile);
  const result = reviewPortfolioDraft(raw, brief);
  const draft = PortfolioDraft.safeParse(raw);
  if (!draft.success) {
    process.stdout.write(JSON.stringify({ ...result, critique: null }, null, 2) + "\n");
    return 1;
  }
  const critiqueInput = await readCritique(values);
  const { review: reviewed, critique } = critiquePortfolio(draft.data, brief, result, critiqueInput, values.round === undefined ? 0 : Number(values.round));
  process.stdout.write(JSON.stringify({ ...reviewed, critique }, null, 2) + "\n");
  return reviewed.pass ? 0 : 1;
}

async function render(values: Values, profile: Profile, profilePath: string): Promise<number> {
  const { raw, brief } = await loadDraftAndBrief(values, profile);
  const result = reviewPortfolioDraft(raw, brief);
  const parsed = PortfolioDraft.safeParse(raw);
  if (!result.pass || !parsed.success) {
    process.stdout.write(JSON.stringify({ written: false, review: result }, null, 2) + "\n");
    return 1;
  }
  const draft = parsed.data;
  // Opt-in critic gate, as for the CV: fails closed on an unreadable, invalid,
  // stale or failing critique. Without --critique the critic is advisory.
  if (values.critique !== undefined) {
    const { critique } = critiquePortfolio(draft, brief, result, await readCritique(values), values.round === undefined ? 0 : Number(values.round));
    if (critique.next.action !== "ship") {
      process.stdout.write(JSON.stringify({ written: false, review: result, critique }, null, 2) + "\n");
      return 1;
    }
  }

  const format = values.format ?? "html";
  const config = loadConfig();
  const owner = profileDocumentName(profile.identity);
  const name = [owner && documentNameSlug(owner, config), documentNameSlug(draft.company, config), documentNameSlug(draft.role, config), "Portfolio"].filter(Boolean).join(config.fieldSeparator);
  const relative = join(applicationDir(draft.company, config, values.date), `${name}.${format}`);
  const outPath = values.out ? resolve(process.cwd(), values.out) : join(ROOT, relative);
  if (extname(outPath).toLowerCase() !== `.${format}`) return error(`--out must end in .${format} for --format ${format}`, "BAD_OUT");
  // Never replace an input: the profile, the draft, the posting or the critique.
  for (const input of [profilePath, values.draft, values.job, values.critique].filter((item): item is string => Boolean(item) && item !== "-")) {
    if (sameFile(outPath, resolve(process.cwd(), input))) return error("portfolio output must not replace an input file", "INPUT_OUTPUT_CONFLICT");
  }
  // Never write through a link at --out, dangling or not, even with --force
  // (Sam LOW-1, PR #20 @ d021489). placeOutput closes the race after this check.
  const existing = lstatOrNothing(outPath);
  if (existing?.isSymbolicLink()) return error("output path is a symbolic link; refusing to write through it", "BAD_OUT", { file: outPath });
  if (existing && !existing.isFile()) return error("output path is not a regular file", "BAD_OUT");
  if (existing && !values.force) return error("output exists; pass --force to overwrite it", "OUTPUT_EXISTS", { file: outPath });

  const page = renderPortfolio({ draft, profile, blueprint: brief.blueprint, skin: values.template });
  // Build in a private directory next to the output, so the final move is one rename or link.
  let staging: string;
  try {
    mkdirSync(dirname(outPath), { recursive: true });
    staging = mkdtempSync(join(dirname(outPath), ".portfolio-out-"));
  } catch (cause) {
    return error(cause instanceof Error ? cause.message : String(cause), "WRITE_FAILED");
  }
  const staged = join(staging, `portfolio.${format}`);
  let pdf: PortfolioPdfReceipt | undefined;
  try {
    try {
      if (format === "pdf") pdf = exportPortfolioPdf(page.html, staged, page.requiredText);
      else writeFileSync(staged, page.html, { flag: "wx", mode: 0o644 });
    } catch (cause) {
      return error(cause instanceof Error ? cause.message : String(cause), format === "pdf" ? "PDF_EXPORT_FAILED" : "WRITE_FAILED");
    }
    try {
      placeOutput(staged, outPath, Boolean(values.force));
    } catch (cause) {
      if (cause instanceof OutputExists) return error("output exists; pass --force to overwrite it", "OUTPUT_EXISTS", { file: outPath });
      return error(cause instanceof Error ? cause.message : String(cause), "WRITE_FAILED");
    }
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
  const real = realpathSync(outPath);
  const shown = real.startsWith(realpathSync(ROOT) + "/") ? real.slice(realpathSync(ROOT).length + 1) : real;
  process.stdout.write(JSON.stringify({
    written: true,
    file: shown,
    format,
    skin: values.template ?? DEFAULT_SKIN,
    blueprint: brief.blueprint.name,
    provisionalBlueprint: brief.blueprint.provisional,
    sections: { rendered: page.rendered, omitted: page.omitted },
    ...(pdf ? { pdf } : {}),
    review: result,
  }, null, 2) + "\n");
  return 0;
}
