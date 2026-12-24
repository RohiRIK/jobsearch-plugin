/**
 * Does a claim say more than the evidence it cites?
 *
 * Citing a real evidence ID proved only that the ID exists: a draft could cite
 * a Terraform line and claim a doctorate, a patent or "ninety percent", and
 * pass. These checks compare the words of a claim with the words of its
 * evidence. They are lexical, so they catch invented specifics (tools,
 * credentials, people led, spelled-out figures, facts from another role), not
 * every distortion of meaning; what remains is for the critic and the reader.
 *
 * Rules that compare ordinary prose (NUMBER_OUT_OF_CONTEXT, CLAIM_UNRELATED,
 * WEAK_SUPPORT, the leadership rule) run on English drafts only: a Hebrew
 * bullet shares no words with an English profile line. Tools, credentials with
 * Latin names and digits are checked in every language.
 */
import type { ApplicationBrief, ApplicationDraft, DraftFinding, EvidenceClaim, EvidenceItem } from "./application-draft.js";
import { GENERIC_SKILL_TERMS, SKILL_TERMS, containsSkillTerm, matchProfileSkill } from "./skill-vocabulary.js";

interface Helpers {
  allClaims: Array<{ path: string; claim: EvidenceClaim; candidateRequired: boolean }>;
  /** Letter text that asserts something about the candidate (employer sentences excluded, and disclosures when `declared`). */
  letterClaims: (text: string, mentions: (text: string) => boolean, declared: boolean) => boolean;
  splitSentences: (text: string) => string[];
  aboutEmployerOnly: (sentence: string) => boolean;
  disclosesGap: (sentence: string) => boolean;
  figures: (text: string) => string[];
  /** Figures in the text that none of the evidence lines backs. Each line is read once per review. */
  unbackedFigures: (claim: string, evidence: readonly EvidenceItem[]) => string[];
}

const STOPWORDS = new Set(("a an the and or but of to in on for with by from at as into over under across through per via so that this these those which who whose while "
  + "is are was were be been being has have had do does did it its their our your my i we they them he she his her can could would will may might should "
  + "all any each every both other more most than then also up out off about between within without using used use new key several various multiple "
  + "work worked working role team teams company well using based including").split(" "));

/** Words that measure the same thing. Kept short: a synonym list that grows starts to excuse real changes of meaning. */
const SAME_MEASURE = [
  ["cost", "costs", "spend", "spending", "expense", "expenses", "bill"],
  ["user", "users", "employee", "employees", "people", "staff", "accounts", "identities"],
  ["availability", "uptime"],
  ["incident", "incidents", "outage", "outages"],
  ["device", "devices", "endpoint", "endpoints", "laptops"],
  ["customer", "customers", "client", "clients"],
];

function stem(word: string): string {
  const group = SAME_MEASURE.findIndex((words) => words.includes(word));
  if (group >= 0) return `=${group}`;
  return word.length >= 7 ? word.slice(0, 6) : word.replace(/(?:es|s)$/, "");
}

function contentWords(text: string): string[] {
  return (text.toLowerCase().match(/[a-z][a-z+#./-]*[a-z+#]/g) ?? []).flatMap((word) => word.split(/[/-]/)).filter((word) => word.length > 2 && !STOPWORDS.has(word));
}

/** Degrees, certificates, honours: a profile either has them or it does not. Each row is one fact under its usual names. */
const CREDENTIALS: Array<{ name: string; claim: RegExp; proof?: RegExp }> = [
  { name: "doctorate", claim: /\b(?:doctorate|doctoral|ph\.?\s?d|dphil)\b/i },
  { name: "master's degree", claim: /\b(?:master[’']?s(?:\s+degree|\s+in)|m\.?sc|mba|m\.?eng)\b/i, proof: /\b(?:master|m\.?sc|mba|m\.?eng|m\.?a)\b/i },
  { name: "bachelor's degree", claim: /\b(?:bachelor[’']?s?|b\.?sc|b\.?eng)\b/i, proof: /\b(?:bachelor|b\.?sc|b\.?eng|b\.?a)\b/i },
  { name: "degree", claim: /\b(?:university|college|academic|advanced|engineering|science)\s+degree\b|\bgraduated\b/i, proof: /\b(?:degree|diploma|bachelor|master|b\.?sc|m\.?sc|b\.?a|m\.?a|ph\.?d|b\.?eng|m\.?eng)\b/i },
  { name: "patent", claim: /\bpatent(?:s|ed)?\b/i },
  { name: "award", claim: /\b(?:award(?:s|ed|-winning)?|prize|honou?red)\b/i, proof: /\b(?:award|prize|honou?r)/i },
  { name: "publication", claim: /\b(?:published\s+(?:author|researcher|paper|book)|author\s+of|co-?authored)\b/i, proof: /\b(?:publish|author|paper|book|blog|article)/i },
  { name: "security clearance", claim: /\b(?:security\s+clearance|(?:secret|top.secret|sc|dv)[\s-]clear(?:ed|ance))\b/i, proof: /\bclear(?:ed|ance)\b/i },
  { name: "professional certification", claim: /\b(?:certified|certifications?|certificates?|accredited)\b/i, proof: /\b(?:certifi|accredit|[A-Z]{2,3}-\d{3}\b)/i },
];
/** Named certificates. Matched one by one: holding AZ-104 does not back SC-300. */
const CERTIFICATE_NAME = /\b(?:CISSP|CISM|CISA|CCSP|SSCP|CRISC|OSCP|OSCE|OSWE|CEH|GIAC|GSEC|GCIH|CKA|CKAD|CKS|CCNA|CCNP|CCIE|RHCSA|RHCE|PMP|PRINCE2|ITIL|TOGAF|CompTIA|Security\+|Network\+|(?:AZ|SC|MS|MD|DP|AI|PL)-\d{3})(?![A-Za-z\d])/g;

const LEADERSHIP_CLAIM = /\b(?:led|leading|headed|directed|spearheaded|supervised|managed\s+(?:a\s+|the\s+)?(?:\S+\s+){0,3}?(?:team|teams|engineers|people|staff|developers|department)|team\s+lead(?:er)?|head\s+of)\b/i;
const LEADERSHIP_PROOF = /\b(?:led|lead|leads|leading|leadership|head(?:ed|s)?|direct(?:ed|s|or)|spearhead\w*|supervis\w*|manag(?:ed|es|er|ing|ement)|own(?:ed|s|er)|mentor\w*|coordinat\w*)\b/i;
const EXECUTIVE = /\b(?:the\s+board|board\s+of\s+directors|chief\s+\w+(?:\s+officers?)?|ceo|cto|cio|ciso|cfo|c-(?:level|suite)|executives?)\b/i;
const EXECUTIVE_PROOF = /\b(?:board|chief|ceo|cto|cio|ciso|cfo|c-(?:level|suite)|executives?|leadership|senior\s+management)\b/i;

const UNITS: Record<string, number> = {
  two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15,
  sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};
const SCALES: Record<string, number> = { hundred: 100, thousand: 1_000, million: 1_000_000, billion: 1_000_000_000 };
const WORD = Object.keys(UNITS).join("|");
const COUNTED = "percent|per\\s?cent|times|years?|months?|weeks?|days?|hours?|people|persons?|users?|employees|staff|engineers?|developers?|clients?|customers?|compan(?:y|ies)|organi[sz]ations?|tenants?|teams?|countr(?:y|ies)|continents?|regions?|offices?|sites?|servers?|devices?|endpoints?|applications?|apps|systems|services|clusters?|projects?|migrations?|euros?|dollars?|pounds?|shekels?|incidents?|tickets?";
/** "ninety percent", "two million euros", "fifteen years", "three enterprise clients", "a hundred servers". */
const NUMBER_WORDS = new RegExp(`\\b((?:${WORD}|an?(?=\\s+(?:hundred|thousand|million|billion)))(?:[\\s-](?:${WORD}))?)((?:\\s+(?:hundred|thousand|million|billion))*)(?:\\s+(?:and\\s+)?(?!${COUNTED})[a-z-]+){0,2}?\\s+(${COUNTED})\\b`, "gi");
const SCALE_ONLY = new RegExp(`\\b(dozens|hundreds|thousands|millions|billions)\\s+of\\b`, "gi");
const SCALE_MINIMUM: Record<string, number> = { dozens: 24, hundreds: 100, thousands: 1_000, millions: 1_000_000, billions: 1_000_000_000 };

interface WrittenNumber { text: string; value: number; percent: boolean; atLeast: boolean }

/** Figures spelled out in words, which a scan for digits never sees. */
export function writtenNumbers(text: string): WrittenNumber[] {
  const found: WrittenNumber[] = [];
  for (const match of text.matchAll(NUMBER_WORDS)) {
    const base = match[1]!.toLowerCase().split(/[\s-]+/).reduce((sum, word) => sum + (UNITS[word] ?? 1), 0);
    const value = (match[2] ?? "").toLowerCase().split(/\s+/).filter(Boolean).reduce((product, word) => product * SCALES[word]!, base);
    found.push({ text: match[0], value, percent: /^per/i.test(match[3]!), atLeast: false });
  }
  for (const match of text.matchAll(SCALE_ONLY)) found.push({ text: match[0], value: SCALE_MINIMUM[match[1]!.toLowerCase()]!, percent: false, atLeast: true });
  return found;
}

/** Numbers a line states, in digits or words. */
function statedNumbers(text: string): Array<{ value: number; percent: boolean; atLeast: boolean }> {
  const digits = [...text.matchAll(/(\d{1,3}(?:[,\s\u00A0]\d{3})+|\d+(?:\.\d+)?)\s?(k|m|b|thousand|million|billion)?\b\s?(%|percent)?/gi)].map((match) => {
    const factor = { k: 1e3, thousand: 1e3, m: 1e6, million: 1e6, b: 1e9, billion: 1e9 }[(match[2] ?? "").toLowerCase()] ?? 1;
    return { value: Number(match[1]!.replace(/[,\s\u00A0]/g, "")) * factor, percent: Boolean(match[3]), atLeast: false };
  });
  return [...digits, ...writtenNumbers(text)];
}

function backsNumber(claim: WrittenNumber, evidence: ReturnType<typeof statedNumbers>): boolean {
  return evidence.some((item) => item.percent === claim.percent && (claim.atLeast ? item.value >= claim.value : item.value === claim.value && !item.atLeast));
}

/** Words that describe a kind of work, not a thing one can have or lack. A skill item may add them to the profile's own terms. */
const SKILL_FRAME = new Set(("administration administering analysis and architecture assessment assessments automation based best build building compliance concepts configuration consulting control controls "
  + "coordination delivery deployment design development discovery documentation engineering enforcement environments framework frameworks fundamentals governance hardening implementation improvement "
  + "infrastructure infrastructure-as-code integration integrations lifecycle maintenance management migration migrations modern modernization monitoring operations optimization optimisation orchestration pipelines "
  + "planning platform platforms policies policy practices process processes programming protection provisioning remediation reporting response reviews scripting security services solution solutions stakeholder "
  + "strategy support systems tooling tools training troubleshooting tuning workflow workflows role access cloud data identity network").split(" ").map(stem));

const roleOf = (id: string): number | null => {
  const match = /^profile:experience:(\d+)(?::|$)/.exec(id);
  return match ? Number(match[1]) : null;
};
const isWork = (id: string) => /^profile:(?:experience:\d+:(?:responsibility|achievement):\d+|project:)/.test(id);

export function reviewClaimTruth(draft: ApplicationDraft, brief: ApplicationBrief, helpers: Helpers): DraftFinding[] {
  const findings: DraftFinding[] = [];
  // Contract v1 drafts predate these rules and get warnings, like the rubric rules.
  const severity: DraftFinding["severity"] = draft.version === 2 ? "error" : "warning";
  const report = (code: string, message: string, path: string, level = severity) => findings.push({ severity: level, code, message, path });
  const english = /^en(?:glish)?\b/i.test(draft.language.trim());

  const profile = brief.evidence.filter((item) => item.source === "profile");
  const allById = new Map(brief.evidence.map((item) => [item.id, item]));
  const byId = new Map(profile.map((item) => [item.id, item]));
  const join = (items: readonly EvidenceItem[]) => items.map((item) => item.text).join("\n");
  const profileText = join(profile);
  const profileStems = new Set(contentWords(profileText).map(stem));
  const workText = join(profile.filter((item) => item.kind !== "skill"));
  const roleTexts = new Map<number, string>();
  const roleText = (role: number) => {
    let text = roleTexts.get(role);
    if (text === undefined) roleTexts.set(role, (text = join(profile.filter((item) => roleOf(item.id) === role || item.engagement === role))));
    return text;
  };

  const backed = new Map<string, boolean>();
  /** Is `term` named in a body of evidence, by any of its aliases? Cached: a scope is long and terms repeat. */
  const named = (scope: string, text: string, term: string) => {
    const key = `${scope}\n${term}`;
    let value = backed.get(key);
    if (value === undefined) backed.set(key, (value = matchProfileSkill(term, text) !== null));
    return value;
  };
  const tools = (text: string) => {
    const found = SKILL_TERMS.filter((term) => !GENERIC_SKILL_TERMS.has(term) && containsSkillTerm(text, term));
    return found.filter((term) => !found.some((other) => other !== term && other.length > term.length && containsSkillTerm(other, term)));
  };
  // "go" and "rest" are also English words; only a skills list uses them as names.
  const proseTools = (text: string) => tools(text).filter((term) => !["go", "rest", "express", "spring", "rails", "bun", "swift", "rust", "exchange", "react", "git", "jit", "defender", "sentinel"].includes(term) || new RegExp(`\\b${term[0]!.toUpperCase()}${term.slice(1)}\\b`).test(text.replace(/^\W*\w+/, "")));

  const credentials = (text: string): Array<{ name: string; proven: boolean; pattern: RegExp }> => [
    ...CREDENTIALS.filter((item) => item.claim.test(text)).map((item) => ({ name: item.name, proven: (item.proof ?? item.claim).test(profileText), pattern: item.claim })),
    ...[...new Set([...text.matchAll(CERTIFICATE_NAME)].map((match) => match[0]))].map((name) => {
      const pattern = new RegExp(`(?<![A-Za-z\\d])${name.replace(/[+]/g, "\\+")}(?![A-Za-z\\d])`, "i");
      return { name, proven: pattern.test(profileText), pattern };
    }),
  ];
  const credentialMessage = (name: string) => `The profile has no ${name}. Remove it, or add it to the profile if it is true.`;

  // ── CV claims ──────────────────────────────────────────────────────────
  for (const { path, claim, candidateRequired } of helpers.allClaims) {
    if (!candidateRequired) continue;
    const cited = claim.evidenceIds.map((id) => byId.get(id)).filter((item): item is EvidenceItem => Boolean(item));
    if (cited.length === 0) continue; // already MISSING_PROFILE_EVIDENCE
    const citedText = join(cited);
    const skill = path.startsWith("cv.skills.");
    const bulletRole = /^cv\.experience\.(\d+)\./.exec(path);
    const role = bulletRole ? draft.cv.experience[Number(bulletRole[1])]!.sourceIndex : null;

    if (role !== null) {
      const foreign = claim.evidenceIds.filter((id) => roleOf(id) !== null && roleOf(id) !== role);
      if (foreign.length > 0) report("EVIDENCE_FROM_OTHER_ROLE", `${foreign.join(", ")} belongs to another role, so this bullet says the work was done where it was not. Cite this role's own evidence or move the bullet.`, path);
    }

    for (const credential of credentials(claim.text)) if (!credential.proven) report("CREDENTIAL_NOT_IN_PROFILE", credentialMessage(credential.name), path);

    if (skill) {
      for (const term of tools(claim.text)) {
        if (!named("profile", profileText, term)) report("SKILL_NOT_IN_PROFILE", `'${term}' appears nowhere in the profile. Remove it, or add it to the profile if it is true.`, path);
      }
      const unknown = [...claim.text.matchAll(/[A-Za-z][A-Za-z+#.-]*[A-Za-z+#]/g)].map((match) => match[0])
        .filter((word) => /[A-Z]/.test(word) && word.length > 2)
        .flatMap((word) => word.split("-").filter((part) => part.length > 2))
        .filter((word) => !STOPWORDS.has(word.toLowerCase()) && !SKILL_FRAME.has(stem(word.toLowerCase())) && !profileStems.has(stem(word.toLowerCase())))
        .filter((word) => !tools(claim.text).some((term) => containsSkillTerm(term, word)));
      if (unknown.length > 0) report("SKILL_NOT_IN_PROFILE", `'${claim.text}': the profile never mentions ${[...new Set(unknown)].map((word) => `'${word}'`).join(", ")}. Name the skill as the profile does, or add it there if it is true.`, path);
      continue;
    }

    // A tool named in a sentence says it was used. A saved skill label does not
    // show that; for a role's bullet, neither does another role's work.
    for (const term of proseTools(claim.text)) {
      const scope = role === null ? workText : `${roleText(role)}\n${citedText}`;
      if (!named(role === null ? "work" : `role:${role}:${path}`, scope, term)) {
        report("TERM_NOT_IN_EVIDENCE", `'${term}' is not in ${role === null ? "any role, project or certificate" : "this role's evidence"}. Remove it, or add the work that shows it to the profile.`, path);
      } else if (role !== null && !named(`cited:${path}`, citedText, term)) {
        report("TERM_NOT_IN_CITED_LINE", `'${term}' is in this role's evidence but not in the cited line; cite the line that shows it.`, path, "warning");
      }
    }

    let stated: ReturnType<typeof statedNumbers> | undefined;
    for (const number of writtenNumbers(claim.text)) {
      if (!backsNumber(number, (stated ??= statedNumbers(citedText)))) report("UNSUPPORTED_NUMBER", `'${number.text}' is a figure in words and is not in the cited evidence.`, path);
    }

    if (EXECUTIVE.test(claim.text) && !EXECUTIVE_PROOF.test(citedText)) {
      report("SENIORITY_NOT_IN_EVIDENCE", `'${EXECUTIVE.exec(claim.text)![0]}' is not in the cited evidence. State who the work was for as the evidence does.`, path);
    }
    if (!english || path === "cv.headline") continue;

    if (LEADERSHIP_CLAIM.test(claim.text) && !LEADERSHIP_PROOF.test(citedText)) {
      report("SENIORITY_NOT_IN_EVIDENCE", `'${LEADERSHIP_CLAIM.exec(claim.text)![0]}' claims leadership, but the cited evidence shows none. Use the verb the evidence supports.`, path);
    }

    const claimWords = contentWords(claim.text);
    const shared = (text: string) => {
      const stems = new Set(contentWords(text).map(stem));
      return claimWords.filter((word) => stems.has(stem(word)));
    };
    // A figure keeps the thing it measures: "18% lower cost" is not "18% better availability".
    for (const figure of helpers.figures(claim.text)) {
      const holders = cited.filter((item) => helpers.unbackedFigures(figure, [item]).length === 0);
      if (holders.length > 0 && holders.every((item) => isWork(item.id) && shared(item.text).length === 0)) {
        report("NUMBER_OUT_OF_CONTEXT", `'${figure}' measures something else in the evidence ("${holders[0]!.text.slice(0, 120)}"). Keep what it measures, in the evidence's own words.`, path);
      }
    }
    const work = cited.filter((item) => isWork(item.id));
    if (claimWords.length >= 4 && work.length > 0) {
      const overlap = shared(citedText);
      if (overlap.length === 0) report("CLAIM_UNRELATED", "The claim shares no word with the evidence it cites. Cite the line it comes from, or rewrite it from that line.", path);
      else if (overlap.length / claimWords.length < 0.2) report("WEAK_SUPPORT", `Only ${[...new Set(overlap)].join(", ")} of this claim appears in the cited evidence. Check that the evidence says the rest.`, path, "warning");
    }
  }

  // ── Free text no evidence is attached to ───────────────────────────────
  if (draft.version === 2) {
    for (const [index, group] of draft.cv.skills.entries()) {
      const path = `cv.skills.${index}.group`;
      for (const credential of credentials(group.group)) if (!credential.proven) report("CREDENTIAL_NOT_IN_PROFILE", credentialMessage(credential.name), path);
      for (const term of tools(group.group)) {
        if (!named("work", workText, term)) report("TERM_NOT_IN_EVIDENCE", `The group title names '${term}', which no role, project or certificate shows.`, path);
      }
      if (helpers.unbackedFigures(group.group, profile).length > 0 || writtenNumbers(group.group).length > 0) {
        report("UNSUPPORTED_NUMBER", "A skill group title is a label; it may not carry a figure that the profile does not state.", path);
      }
    }
  }
  for (const [field, value] of [["closing", draft.coverLetter.closing], ["recipient", draft.coverLetter.recipient]] as const) {
    if (/\d/.test(value) || writtenNumbers(value).length > 0 || credentials(value).length > 0) {
      report("CLAIM_IN_FREE_TEXT", `The letter's ${field} makes a claim ("${value}"). Claims belong in a paragraph with evidence.`, `coverLetter.${field}`);
    }
  }

  // As for GAP_AS_CLAIM: only a gap listed in strategy.honestGaps may be disclosed by name.
  const declaredGap = (term: string) => draft.strategy.honestGaps.some((gap) => matchProfileSkill(term, gap) !== null);

  // ── Cover letter ───────────────────────────────────────────────────────
  for (const [index, paragraph] of draft.coverLetter.paragraphs.entries()) {
    const path = `coverLetter.paragraphs.${index}`;
    const cited = paragraph.evidenceIds.map((id) => byId.get(id)).filter((item): item is EvidenceItem => Boolean(item));
    const citedText = join(cited);
    const allItems = paragraph.evidenceIds.map((id) => allById.get(id)).filter((item): item is EvidenceItem => Boolean(item));
    const allCited = join(allItems);
    for (const credential of credentials(paragraph.text)) {
      if (!credential.proven && helpers.letterClaims(paragraph.text, (text) => credential.pattern.test(text), true)) report("CREDENTIAL_NOT_IN_PROFILE", credentialMessage(credential.name), path);
    }
    for (const term of proseTools(paragraph.text)) {
      if (!named("work", workText, term) && helpers.letterClaims(paragraph.text, (text) => containsSkillTerm(text, term), declaredGap(term))) {
        report("TERM_NOT_IN_EVIDENCE", `'${term}' is not in any role, project or certificate. Remove it, or say plainly that it is a gap.`, path);
      }
    }
    for (const sentence of helpers.splitSentences(paragraph.text)) {
      if (helpers.aboutEmployerOnly(sentence) || helpers.disclosesGap(sentence)) continue;
      const past = PAST_CLAIM.test(sentence);
      if (past && cited.length === 0) {
        report("MISSING_PROFILE_EVIDENCE", `"${sentence.slice(0, 120)}" says what you did, but the paragraph cites only the posting. Cite the profile line that shows it.`, path);
        break;
      }
      // "your 400-engineer team" quotes the posting; "I managed 400 engineers" may not.
      const source = past && !/\byour?\b/i.test(sentence) ? citedText : allCited;
      if (source !== allCited) {
        for (const figure of helpers.unbackedFigures(sentence, cited)) {
          if (helpers.unbackedFigures(figure, allItems).length === 0) report("UNSUPPORTED_NUMBER", `Number '${figure}' comes from the posting, but the sentence states it as your own result.`, path);
        }
      }
      for (const number of writtenNumbers(sentence)) {
        if (!backsNumber(number, statedNumbers(source))) report("UNSUPPORTED_NUMBER", `'${number.text}' is a figure in words and is not in the cited evidence.`, path);
      }
      if (past && EXECUTIVE.test(sentence) && !EXECUTIVE_PROOF.test(citedText)) report("SENIORITY_NOT_IN_EVIDENCE", `'${EXECUTIVE.exec(sentence)![0]}' is not in the cited evidence.`, path);
      if (english && past && LEADERSHIP_CLAIM.test(sentence) && !LEADERSHIP_PROOF.test(citedText)) report("SENIORITY_NOT_IN_EVIDENCE", `'${LEADERSHIP_CLAIM.exec(sentence)![0]}' claims leadership, but the cited evidence shows none.`, path);
    }
  }
  return findings;
}

/** "I managed …", "I have built …", "my team ran …": the candidate's own record, not a wish or an opinion. */
const PAST_CLAIM = /\b(?:I|we|my\s+team)(?:[’']ve|\s+have|\s+had)?\s+(?:\w+ly\s+|also\s+|then\s+)?(?:led|ran|built|managed|owned|designed|deployed|delivered|migrated|automated|reduced|cut|saved|increased|improved|launched|created|developed|implemented|configured|operated|supervised|headed|directed|reported\s+to|presented|won|received|earned|hold|holds|held|achieved|administered|maintained|supported|trained|worked\s+(?:as|at|with|on)|spent)\b/i;
