/**
 * JSON for a prompt block. `<` is escaped as \u003c, which JSON reads back
 * as the same string, so a posting or draft value cannot close the tag the
 * block sits in ("</application_context>"; Sam, PR #18 @ 75b71b3).
 */
export function promptJson(value: unknown): string {
  return JSON.stringify(value, null, 2).replace(/</g, "\\u003c");
}

/**
 * A short value written inline in prompt prose (a language name): one line,
 * at most 64 characters, with `<` escaped as in promptJson, so it can neither
 * close a tag nor start a new instruction line (Sam INFO, PR #20 @ d021489).
 */
export function promptText(value: string): string {
  return value.replace(/\s+/g, " ").trim().slice(0, 64).replace(/</g, "\\u003c");
}
