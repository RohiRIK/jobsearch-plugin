/**
 * The scaffolded profile is schema-valid, so "valid" alone said a profile of
 * example.com contact details was ready to use. A field that still equals the
 * shipped example counts as not filled in.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { CODE_ROOT } from "./paths.js";
import { Profile } from "./profile-schemas.js";

export const PLACEHOLDER_KEYS = ["name", "email", "phone", "location", "country", "linkedin", "github", "blog", "headline"] as const;

let example: Profile["identity"] | undefined;
function exampleIdentity(): Profile["identity"] {
  if (example) return example;
  const path = join(CODE_ROOT, "data", "profile.json.example");
  example = existsSync(path) ? Profile.parse(JSON.parse(readFileSync(path, "utf-8"))).identity : {};
  return example;
}

/** Identity fields that still hold the example's value, as `identity.<field>`. */
export function placeholderFields(profile: { identity?: Record<string, unknown> }): string[] {
  const shipped = exampleIdentity();
  return PLACEHOLDER_KEYS.filter((key) => shipped[key] && profile.identity?.[key] === shipped[key]).map((key) => `identity.${key}`);
}

export function placeholderMessage(fields: string[]): string {
  return `the profile still has example values in ${fields.join(", ")}: replace them with real ones, or remove the optional ones`;
}
