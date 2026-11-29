/** Synthetic portfolio fixtures for the example persona. No real person or metric. */
import type { Profile } from "../../src/profile-schemas.js";
import type { PortfolioDraft } from "../../src/portfolio-draft.js";
import { applicationPosting, applicationProfile } from "./application.js";

export const portfolioPosting = applicationPosting;

export function portfolioProfile(): Profile {
  const profile = structuredClone(applicationProfile);
  profile.experience![0].id = "example-labs";
  profile.projects = [
    { ...profile.projects![0]!, engagementId: "example-labs", impact: "Used by 4 platform teams for every release." },
    {
      slug: "release-dashboard",
      name: "Release Dashboard",
      kind: "personal",
      summary: "Dashboard that shows which Terraform changes are waiting for review.",
      domains: ["devops-platform"],
      stack: ["Python", "Terraform"],
      impact: "Replaced a manual weekly spreadsheet check with one page.",
      link: "https://example.com/release-dashboard",
      disclosure: "approved",
    },
    { slug: "client-vault", name: "Client Vault", kind: "work", summary: "Secrets rotation for a client.", domains: ["security"], stack: ["Python"], disclosure: "restricted" },
    { slug: "imported-repo", name: "Imported Repo", kind: "personal", summary: "An imported repository.", domains: ["automation"], stack: ["Python"], disclosure: "unreviewed" },
  ];
  return profile;
}

const claim = (text: string, ...evidenceIds: string[]) => ({ text, evidenceIds });

export function validPortfolioDraft(): PortfolioDraft {
  return {
    version: 1,
    company: "Acme",
    role: "Platform Engineer",
    language: "English",
    sectionOrder: ["hero", "positioning", "featured", "capabilities", "experience", "contact"],
    hero: {
      roleLine: claim("Platform engineer for secure delivery automation", "profile:experience:0"),
      valueProp: claim("I automate cloud environment delivery with Python and Terraform, so platform teams ship through one reviewed pipeline.", "profile:experience:0:achievement:0", "profile:project:delivery-pipeline"),
    },
    positioning: claim(
      "Acme asks for delivery automation in Python and Terraform. My work at Example Labs is exactly that: I automated cloud environment delivery and keep the deployment tooling running with the security team, and the pipeline I built is used by 4 platform teams.",
      "profile:experience:0:achievement:0", "profile:experience:0:responsibility:0", "profile:project:delivery-pipeline",
    ),
    featured: [
      {
        slug: "delivery-pipeline",
        problem: claim("Platform teams each kept their own way to deploy cloud environments.", "profile:project:delivery-pipeline"),
        approach: claim("One reusable deployment pipeline that every platform team can adopt.", "profile:project:delivery-pipeline"),
        execution: claim("Built in Python with Terraform modules, reviewed with the security team.", "profile:project:delivery-pipeline", "profile:experience:0:responsibility:0"),
        outcome: claim("Used by 4 platform teams for every release.", "profile:project:delivery-pipeline"),
        role: claim("I designed and built it at Example Labs.", "profile:project:delivery-pipeline", "profile:experience:0"),
      },
      {
        slug: "release-dashboard",
        problem: claim("Pending Terraform changes were tracked in a manual weekly spreadsheet.", "profile:project:release-dashboard"),
        approach: claim("A dashboard that lists the Terraform changes waiting for review.", "profile:project:release-dashboard"),
        outcome: claim("Replaced the manual weekly spreadsheet check with one page.", "profile:project:release-dashboard"),
      },
    ],
    compact: [],
    capabilities: [
      { group: "Delivery automation", items: [claim("Python", "profile:experience:0:achievement:0"), claim("Terraform", "profile:experience:0:achievement:0", "profile:project:delivery-pipeline")] },
    ],
    experience: [{ sourceIndex: 0, oneLine: claim("Automated cloud environment delivery for the platform.", "profile:experience:0:achievement:0") }],
    contact: { links: ["email", "linkedin"] },
  };
}
