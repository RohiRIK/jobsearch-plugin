import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, test } from "bun:test";
import { normalizeStaging } from "../scripts/profile/merge.js";

describe("normalizeStaging", () => {
  test("maps flat github staging into identity + skills", () => {
    const result = normalizeStaging({
      name: "Jane Doe",
      email: "user@example.com",
      location: "Israel",
      blog: "https://example.com",
      bio: "IT engineer",
      linkedin: null,
      github: "https://github.com/RohiRIK",
      repos: [{ name: "x" }],
      languages: { TypeScript: 10, Shell: 5 },
    });
    expect(result.identity?.name).toBe("Jane Doe");
    expect(result.identity?.github).toBe("https://github.com/RohiRIK");
    expect(result.identity?.headline).toBe("IT engineer");
    expect(result.skills).toEqual([{ category: "Programming Languages", skills: ["TypeScript", "Shell"] }]);
  });

  test("passes through identity-shaped staging unchanged", () => {
    const entry = { identity: { name: "X" }, experience: [{ title: "Dev", company: "Acme" }] };
    expect(normalizeStaging(entry)).toBe(entry as never);
  });

  test("rejects non-http blog values", () => {
    const result = normalizeStaging({ github: "https://github.com/x", blog: "example.com", repos: [] });
    expect(result.identity?.blog).toBeUndefined();
  });

  test("empty strings become undefined", () => {
    const result = normalizeStaging({ github: "https://github.com/x", name: "", repos: [] });
    expect(result.identity?.name).toBeUndefined();
  });
});

describe("merging into a profile the user already has", () => {
  const existing = {
    identity: { name: "Alex Rivera", email: "alex@example.com", headline: "Security engineer" },
    experience: [{ id: "acme", title: "Engineer", company: "Acme", achievements: ["Ran 42 services"] }],
    skills: [{ category: "Cloud", skills: ["Azure"] }],
    adjacentSkills: [{ category: "Lab", skills: ["Rust"] }],
    projects: [{ slug: "sso", name: "SSO", kind: "work", summary: "x", domains: [], stack: [] }],
    certifications: [{ name: "MS-900" }],
    workPreferences: { remote: true, hybrid: true, relocation: false },
  };
  const staged = {
    identity: { name: "alexr", headline: "I like code", location: "Haifa" },
    experience: [{ title: "engineer", company: "ACME" }, { title: "Analyst", company: "Beta" }],
    skills: [{ category: "Languages", skills: ["azure", "Rust", "Go"] }],
  };

  function workspace(profile: unknown): { dir: string; path: string; run: (...args: string[]) => { code: number; out: Record<string, unknown>; err: string } } {
    const dir = mkdtempSync(join(tmpdir(), "merge-"));
    mkdirSync(join(dir, "data", "staging"), { recursive: true });
    writeFileSync(join(dir, "data", "staging", "manual.json"), JSON.stringify(staged));
    const path = join(dir, "data", "profile.json");
    if (profile !== undefined) writeFileSync(path, typeof profile === "string" ? profile : JSON.stringify(profile));
    return {
      dir, path,
      run: (...args) => {
        const proc = Bun.spawnSync([process.execPath, join(import.meta.dir, "../scripts/profile/merge.ts"), ...args], { env: { ...process.env, JOB_SEARCH_HOME: dir }, stdout: "pipe", stderr: "pipe" });
        return { code: proc.exitCode, out: JSON.parse(proc.stdout.toString() || "{}"), err: proc.stderr.toString() };
      },
    };
  }

  test("imports add what is missing and change nothing the user wrote", () => {
    const { dir, path, run } = workspace(existing);
    try {
      const result = run();
      expect(result.code, result.err).toBe(0);
      const after = JSON.parse(readFileSync(path, "utf-8"));
      expect(after.identity).toEqual({ ...existing.identity, location: "Haifa" });
      expect(after.experience).toEqual([existing.experience[0], { title: "Analyst", company: "Beta" }]);
      expect(after.skills).toEqual([existing.skills[0], { category: "Languages", skills: ["Go"] }]);
      for (const key of ["adjacentSkills", "projects", "certifications", "workPreferences"] as const) expect(after[key]).toEqual(existing[key]);
      expect(result.out.kept).toEqual(["identity.name", "identity.headline"]);
      expect(JSON.parse(readFileSync(String(result.out.backup), "utf-8"))).toEqual(existing);
      // A second run has nothing left to add.
      expect(run().out.added).toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("example values are replaced by imported ones", () => {
    const { dir, path, run } = workspace(readFileSync(join(import.meta.dir, "../data/profile.json.example"), "utf-8"));
    try {
      expect(run().code).toBe(0);
      expect(JSON.parse(readFileSync(path, "utf-8")).identity).toMatchObject({ name: "alexr", location: "Haifa" });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("an unreadable profile stops the merge and is left as it was", () => {
    const { dir, path, run } = workspace("{ broken");
    try {
      const result = run();
      expect(result.code).toBe(1);
      expect(result.err).toContain("BAD_STATE");
      expect(readFileSync(path, "utf-8")).toBe("{ broken");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  test("--replace rebuilds from the sources alone, after a backup", () => {
    const { dir, path, run } = workspace(existing);
    try {
      const result = run("--replace");
      expect(result.code).toBe(0);
      expect(JSON.parse(readFileSync(path, "utf-8")).projects).toBeUndefined();
      expect(existsSync(String(result.out.backup))).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
