import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { applicationProfile } from "./fixtures/application.js";

const ROOT = resolve(import.meta.dir, "..");

/** The real server in an isolated workspace, on a port that was free a moment ago. */
async function start(dir: string, env: Record<string, string> = {}) {
  const probe = Bun.serve({ port: 0, fetch: () => new Response() });
  const port = probe.port!;
  await probe.stop(true);
  const base: Record<string, string | undefined> = { ...process.env, JOB_SEARCH_HOME: dir, TRACKER_DB: "", HOST: "127.0.0.1", ALLOWED_HOSTS: "", API_KEY: "", ...env };
  const proc = Bun.spawn([process.execPath, join(ROOT, "scripts/api/server.ts"), "--port", String(port)], { env: base, stdout: "pipe", stderr: "inherit" });
  await proc.stdout.getReader().read(); // the "listening" line
  const call = async (path: string, init: RequestInit = {}) => {
    const res = await fetch(`http://127.0.0.1:${port}${path}`, init);
    return { status: res.status, body: res.headers.get("content-type")?.includes("json") ? await res.json() : await res.text() };
  };
  return { port, call, stop: async () => { proc.kill(); await proc.exited; } };
}

let dir: string;
beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "api-"));
  mkdirSync(join(dir, "data"));
  writeFileSync(join(dir, "data", "profile.json"), JSON.stringify(applicationProfile));
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe("without an API key", () => {
  let api: Awaited<ReturnType<typeof start>>;
  beforeAll(async () => { api = await start(dir, { ALLOWED_HOSTS: "nas.local" }); });
  afterAll(() => api.stop());
  const application = (company: string) => ({ method: "POST", body: JSON.stringify({ company, role: "Engineer" }) });

  test("serves local clients and the dashboard's own page", async () => {
    expect((await api.call("/api/profile")).body.identity.name).toBe("Alex Rivera");
    expect((await api.call("/")).status).toBe(200);
    const own = await api.call("/api/applications", { ...application("Acme"), headers: { origin: `http://127.0.0.1:${api.port}` } });
    expect(own.status).toBe(201);
    expect((await api.call("/api/applications", { headers: { host: `localhost:${api.port}` } })).body.applications).toHaveLength(1);
    expect((await api.call("/api/profile", { headers: { host: "nas.local" } })).status).toBe(200);
  });

  test("another web page cannot write", async () => {
    for (const origin of ["https://evil.example", "null", "http://127.0.0.1:1", `http://127.0.0.1:${api.port}.evil.example`]) {
      const res = await api.call("/api/applications", { ...application("Evil"), headers: { origin, "content-type": "text/plain" } });
      expect(res.status, origin).toBe(403);
      expect(res.body.code).toBe("FORBIDDEN_ORIGIN");
    }
    expect((await api.call("/api/applications")).body.applications).toHaveLength(1);
  });

  test("a rebound domain cannot read the profile", async () => {
    for (const host of ["evil.example", `evil.example:${api.port}`, `localhost.evil.example:${api.port}`]) {
      expect((await api.call("/api/profile", { headers: { host } })).status, host).toBe(403);
    }
  });

  test("answers bad input with 4xx", async () => {
    expect((await api.call("/api/applications", { method: "POST", body: "{" })).body.code).toBe("BAD_JSON");
    expect((await api.call("/api/applications", { method: "POST", body: "{}" })).status).toBe(400);
    expect((await api.call("/api/applications", application("Acme"))).status).toBe(409);
    expect((await api.call("/api/applications/app_none", { method: "PATCH", body: JSON.stringify({ status: "applied" }) })).status).toBe(404);
    expect((await api.call("/api/score", { method: "POST", body: JSON.stringify({ text: "" }) })).status).toBe(400);
    expect((await api.call("/api/nothing")).status).toBe(404);
  });

  test("updates and scores", async () => {
    const [{ id }] = (await api.call("/api/applications")).body.applications;
    expect((await api.call(`/api/applications/${id}`, { method: "PATCH", body: JSON.stringify({ status: "applied" }) })).body.status).toBe("applied");
    const score = await api.call("/api/score", { method: "POST", body: JSON.stringify({ text: "Platform Engineer. Requirements: Python, Terraform." }) });
    expect(score.status).toBe(200);
    expect(score.body.score).toBeGreaterThan(0);
  });
});

test("with an API key, the key decides and any host name works", async () => {
  const api = await start(dir, { API_KEY: "test-key" });
  try {
    expect((await api.call("/api/profile")).status).toBe(401);
    expect((await api.call("/api/profile", { headers: { "x-api-key": "wrong" } })).status).toBe(401);
    expect((await api.call("/api/profile", { headers: { "x-api-key": "test-key", host: "server.lan" } })).status).toBe(200);
  } finally {
    await api.stop();
  }
});
