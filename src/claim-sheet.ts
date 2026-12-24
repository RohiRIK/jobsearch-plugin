/**
 * Every claim of an application next to the evidence it rests on, for the
 * candidate to read before approving. Review compares words and the critic is
 * a model; only the candidate knows what is true.
 */
import { skillClaims, type ApplicationBrief, type ApplicationDraft, type DraftReview, type EvidenceClaim } from "./application-draft.js";

/** Text from the draft, the profile and the posting is data: it must not add headings, links or HTML to the sheet. */
const plain = (text: string) => text.replace(/\s+/g, " ").trim().replace(/[\\`*_[\]<>|#]/g, "\\$&");

export function renderClaimSheet(draft: ApplicationDraft, brief: ApplicationBrief, review: DraftReview): string {
  const evidence = new Map(brief.evidence.map((item) => [item.id, item]));
  const lines = [
    `# Claims to approve: ${plain(draft.role)}, ${plain(draft.company)}`,
    "",
    "Each statement is followed by the profile lines it rests on. Approve only if every statement is true. If one is not, have the draft changed and rendered again.",
  ];
  const section = (title: string, claims: Array<{ path: string; claim: EvidenceClaim }>) => {
    if (claims.length === 0) return;
    lines.push("", `## ${title}`);
    for (const { path, claim } of claims) {
      lines.push("", `**${plain(claim.text)}**`, "");
      for (const id of claim.evidenceIds) {
        const item = evidence.get(id);
        // The whole posting is not evidence about the candidate; naming it is enough.
        lines.push(id === "job:posting" ? "- The job posting" : `- ${item?.source === "job" ? "Posting: " : ""}${plain(item?.text ?? id)}`);
      }
      for (const finding of review.findings.filter((entry) => entry.path === path)) lines.push(`- ⚠ ${plain(finding.message)}`);
    }
  };
  section("Headline and summary", [{ path: "cv.headline", claim: draft.cv.headline }, { path: "cv.summary", claim: draft.cv.summary }]);
  section("Skills", skillClaims(draft));
  for (const [index, entry] of draft.cv.experience.entries()) {
    section(`Role: ${plain(evidence.get(`profile:experience:${entry.sourceIndex}`)?.text ?? String(entry.sourceIndex))}`, entry.bullets.map((claim, bullet) => ({ path: `cv.experience.${index}.bullets.${bullet}`, claim })));
  }
  for (const [index, entry] of draft.cv.projects.entries()) {
    section(`Project: ${plain(entry.slug)}`, [
      { path: `cv.projects.${index}.description`, claim: entry.description },
      ...entry.highlights.map((claim, highlight) => ({ path: `cv.projects.${index}.highlights.${highlight}`, claim })),
    ]);
  }
  section("Cover letter", draft.coverLetter.paragraphs.map((claim, index) => ({ path: `coverLetter.paragraphs.${index}`, claim })));
  return `${lines.join("\n")}\n`;
}
