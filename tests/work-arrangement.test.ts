import { describe, expect, test } from "bun:test";
import { scoreJob } from "../scripts/match/score-job.js";
import { summarizeText } from "../scripts/jobs/summarize.js";
import { officeDaysPerWeek, workArrangement } from "../src/work-arrangement.js";

describe("workArrangement", () => {
  const cases: Record<string, string[]> = {
    onsite: [
      "5 days in the office. No remote work.",
      "This is not a remote position; you will work from our Tel Aviv office.",
      "On-site role. We do not offer hybrid or remote work.",
      "Office based. Remote work is not available.",
      "Office: Berlin. Remote: No",
      "On-site only, this role isn't remote.",
      "Non-remote role at our office.",
      "This role cannot be remote. On-site in Haifa.",
      "Our office is in Ramat Gan. Experience with remote access VPN and remote desktop.",
      "עבודה במשרד בלבד, אין אפשרות לעבודה מרחוק",
      "עבודה במשרד, ללא עבודה מרחוק",
    ],
    remote: [
      "This is a fully remote position",
      "Remote (EU). No travel required.",
      "Work remotely from anywhere",
      "There is no office. Remote work is the norm.",
      "Remote role supporting remote teams",
      "משרה מרחוק",
      "Not only backend work. Remote.",
    ],
    hybrid: [
      "Hybrid, 2 days in the office",
      "Hybrid role. Fully remote is not possible.",
      "Remote or hybrid",
      "No remote work, but hybrid is fine: 3 days in the office",
      "עבודה היברידית",
    ],
    unknown: ["Python developer", "Manage remote access for customers"],
  };
  for (const [expected, texts] of Object.entries(cases)) {
    for (const text of texts) test(`${expected}: ${text}`, () => expect(workArrangement(text) as string).toBe(expected));
  }
});

test("officeDaysPerWeek", () => {
  const cases: Array<[string, number | null]> = [
    ["5 days in the office. No remote work", 5],
    ["in the office 5 days per week", 5],
    ["On-site role in Berlin, 5 days a week in the office", 5],
    ["Hybrid: three days on-site", 3],
    ["2 office days", 2],
    ["This is a fully on-site role", 5],
    ["5 ימים במשרד", 5],
    ["חמישה ימים בשבוע במשרד", 5],
    ["25 days holiday. Nice office.", null],
    ["Our office opened 5 years ago", null],
    ["Respond within 2 days", null],
  ];
  for (const [text, days] of cases) expect(officeDaysPerWeek(text), text).toBe(days);
});

test("a denied remote option reaches the office-day deal-breaker", () => {
  const profile = { identity: { name: "A" }, workPreferences: { remote: true, hybrid: true, relocation: true, maxOfficeDaysPerWeek: 4 } };
  const result = scoreJob(summarizeText("Requirements: Docker. 5 days in the office. No remote work."), profile);
  expect(result.eligibility.status).toBe("ineligible");
});
