/**
 * Where a posting says the work happens. A wrong "remote" hides the office-day
 * deal-breaker, so a denied word ("No remote work") never counts as an offer,
 * and neither does a use of "remote" that is not about location.
 */
export type WorkArrangement = "remote" | "hybrid" | "onsite" | "unknown";

const MODE = "(?:fully[\\s-]+|100%\\s+)?(?:remote(?:ly)?|hybrid)";
const NOUN = "(?:[\\s-]+(?:work(?:ing)?|positions?|roles?|jobs?|options?|arrangements?|policy|model|setup|candidates?))*";
/** Words that may stand between the denial and the mode: "is not currently a fully remote role". */
const FILLER = "(?:(?:a|an|any|be|is|the|this|currently|available|for|as|offer|offering|offered|support|supporting|supported|provide|consider|considering|accept|accepting|allow|allowing|possible|to|work(?:ing)?|jobs?|roles?|positions?|options?|or|nor|hybrid|remote)\\s+){0,5}";

const DENIED = [
  // "no remote work", "not a remote role", "we do not offer hybrid or remote work", "non-remote"
  new RegExp(`\\b(?:no|not|non|without|never|cannot|(?:is|are|do|does|ca)n['’]?t)[\\s-]+${FILLER}${MODE}(?:\\s*(?:/|,|or|nor|and)\\s*${MODE})*\\b${NOUN}`, "gi"),
  // "remote work is not available", "remote: no"
  new RegExp(`\\b${MODE}${NOUN}\\s+(?:is|are|will\\s+be)(?:\\s+(?:not|never)|n['’]?t)\\s+(?:currently\\s+)?(?:be\\s+)?(?:an?\\s+)?(?:available|possible|offered|options?|allowed|permitted|supported|considered|accepted|provided)\\b`, "gi"),
  new RegExp(`\\b${MODE}${NOUN}\\s+(?:is\\s+|are\\s+)?(?:unavailable|not\\s+(?:available|possible|offered|allowed|permitted|supported|considered|accepted))\\b`, "gi"),
  new RegExp(`\\b${MODE}${NOUN}\\s*[:?–-]\\s*(?:no|not|none|n/a)\\b`, "gi"),
  /(?:לא|אין|ללא|בלי)\s+(?:(?:אפשרות|אפשרי|ניתן|אופציה|עבודה|לעבודה|לעבוד|משרה|מתאפשרת?|של)\s+){0,4}(?:מרחוק|היברידית?|היברידי)/g,
  /(?:עבודה\s+)?(?:מרחוק|היברידית?|היברידי)\s*[:–-]?\s*(?:לא|אינה|אינו|איננה)(?![א-ת])/g,
];

/** "Remote access", "remote desktop": the technology, not the workplace. */
const NOT_A_WORKPLACE = /\bremote[\s-]+(?:access|desktop|support|monitoring|management|administration|server|servers|sites?|offices?|branch(?:es)?|teams?|users?|employees|workforce|hands|connectivity|connections?|control|sensing|procedure|code|execution|assistance|endpoints?|devices?|locations?|clients?|customers?)\b/gi;

export function workArrangement(text: string): WorkArrangement {
  let offered = text;
  for (const pattern of DENIED) offered = offered.replace(pattern, " ");
  offered = offered.replace(NOT_A_WORKPLACE, " ");
  if (/\bhybrid\b|היברידי/i.test(offered)) return "hybrid";
  if (/\bremote(?:ly)?\b|מרחוק/i.test(offered)) return "remote";
  return /on.?site|\boffices?\b|במשרד|\bin[- ]person\b/i.test(text) ? "onsite" : "unknown";
}

const DAY_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, יום: 1, יומיים: 2, שלושה: 3, ארבעה: 4, חמישה: 5,
};
const COUNT = "([1-7]|one|two|three|four|five)";
const PLACE = "(?:in[- ]?office|on[- ]?site|offices?|in[- ]person)";
const PER_WEEK = "(?:per|a|each|every|/)\\s*week";
const OFFICE_DAYS = [
  new RegExp(`\\b${COUNT}\\s+days?\\s*${PER_WEEK}\\b.{0,50}\\b${PLACE}\\b`, "i"),
  new RegExp(`\\b${PLACE}\\b.{0,50}\\b${COUNT}\\s+days?\\s*${PER_WEEK}\\b`, "i"),
  // The week is often left out: "5 days in the office", "3 office days", "on-site 5 days".
  new RegExp(`\\b${COUNT}\\s+(?:full\\s+)?days?\\s+(?:(?:in|at|from)\\s+)?(?:(?:the|our)\\s+)?${PLACE}\\b`, "i"),
  new RegExp(`\\b${COUNT}\\s+${PLACE}\\s+days?\\b`, "i"),
  new RegExp(`\\b${PLACE}\\s*[:,(-]?\\s*${COUNT}\\s+days?\\b`, "i"),
  /(?<![א-ת\d])([1-7]|יומיים|שלושה|ארבעה|חמישה)\s*(?:ימים\s*)?(?:בשבוע\s*)?(?:מה|ב)משרד/,
];

/** Office days per week the posting states, or null. "Fully on-site" is a full week. */
export function officeDaysPerWeek(text: string): number | null {
  for (const pattern of OFFICE_DAYS) {
    const token = text.match(pattern)?.[1]?.toLowerCase();
    if (token) return DAY_WORDS[token] ?? Number.parseInt(token, 10);
  }
  return /\b(?:fully|100%|full[- ]time)\s+(?:on[- ]?site|in[- ](?:the[- ])?office|office[- ]based)\b/i.test(text) ? 5 : null;
}
