/** Does extracted CV text contain a phone number a parser would recognise? */

const YEAR = "(?:19|20)\\d{2}";
const DATE = `(?:${YEAR}[-/.]\\d{1,2}(?:[-/.]\\d{1,2})?|\\d{1,2}[-/.]\\d{1,2}[-/.](?:\\d{4}|\\d{2})|\\d{1,2}[-/.]${YEAR}|${YEAR})`;
const DATES_ONLY = new RegExp(`^${DATE}(?:[\\s/-]+${DATE})*$`);
const GROUPED_FIGURE = /^\d{1,3}(?:[ .]\d{3})+$/;
/** On one line, and not the tail of an id, a URL or a decimal. */
const CANDIDATE = /(?<![\w./-])(?:\+\s?)?\(?\d(?:[ ().\/-]{0,3}\d){6,16}(?![\w-])/g;

export function hasPhoneNumber(text: string): boolean {
  const plain = text
    .replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "")
    .replace(/[\u00a0\u2007\u2009\u202f]/g, " ")
    .replace(/[\u2010-\u2015\u2212]/g, "-");
  return (plain.match(CANDIDATE) ?? []).some((candidate) => {
    const digits = candidate.replace(/\D/g, "").length;
    if (digits > 15) return false;
    if (candidate.startsWith("+")) return digits >= 7;
    return digits >= 8 && !DATES_ONLY.test(candidate) && !GROUPED_FIGURE.test(candidate);
  });
}
