// @vitest-environment node

/**
 * Copying `.env.example` must not lock the API to the Vite origin, the static
 * server must keep serving a local build, and the API must not sign cookies
 * with a built-in secret.
 */

import { type ChildProcess, spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { createServer } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const repoRoot = path.dirname(fileURLToPath(import.meta.url));

function activeEnvValue(name: string): string | undefined {
  const text = readFileSync(path.join(repoRoot, ".env.example"), "utf8");
  for (const line of text.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    if (trimmed.slice(0, eq).trim() === name) {
      return trimmed.slice(eq + 1).trim();
    }
  }
  return undefined;
}

async function freePort(): Promise<number> {
  const probe = createServer();
  await new Promise<void>((resolve) => {
    probe.listen(0, "127.0.0.1", () => resolve());
  });
  const address = probe.address();
  if (!address || typeof address === "string") {
    throw new Error("Could not allocate a port");
  }
  const { port } = address;
  await new Promise<void>((resolve, reject) => {
    probe.close((err) => (err ? reject(err) : resolve()));
  });
  return port;
}

function startProcess(
  script: string,
  env: NodeJS.ProcessEnv
): { child: ChildProcess; output: () => string } {
  const chunks: string[] = [];
  const child = spawn(process.execPath, ["--import", "tsx", script], {
    cwd: repoRoot,
    env,
    stdio: ["ignore", "pipe", "pipe"]
  });
  child.stdout?.on("data", (chunk: Buffer) => {
    chunks.push(chunk.toString());
  });
  child.stderr?.on("data", (chunk: Buffer) => {
    chunks.push(chunk.toString());
  });
  return { child, output: () => chunks.join("") };
}

async function waitForOk(
  url: string,
  child: ChildProcess,
  output: () => string
) {
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`process exited early:\n${output()}`);
    }
    try {
      const response = await fetch(url);
      if (response.status === 200) return response;
    } catch {
      // Not listening yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`timed out waiting for ${url}\n${output()}`);
}

describe(".env.example", () => {
  it("does not restrict CORS to the Vite dev origin alone", () => {
    const value = activeEnvValue("CORS_ORIGIN");
    const allowed =
      value === undefined || value.length === 0
        ? []
        : value.split(",").map((origin) => origin.trim());
    const blocksProductionUi =
      allowed.length > 0 && !allowed.includes("http://localhost:7000");
    expect(blocksProductionUi).toBe(false);
  });
});

describe("local servers", () => {
  let child: ChildProcess | undefined;

  afterEach(async () => {
    if (!child || child.exitCode !== null) return;
    child.kill("SIGTERM");
    await new Promise((resolve) => child?.once("exit", resolve));
  });

  it("serves well over 200 local static requests without 429", async () => {
    const port = await freePort();
    const started = startProcess("serve.ts", {
      ...process.env,
      PORT: String(port)
    });
    child = started.child;
    const url = `http://127.0.0.1:${port}/healthcheck`;
    await waitForOk(url, child, started.output);

    let ok = 0;
    let tooMany = 0;
    for (let i = 0; i < 220; i++) {
      const response = await fetch(url);
      if (response.status === 200) ok += 1;
      if (response.status === 429) tooMany += 1;
    }

    expect(tooMany).toBe(0);
    expect(ok).toBe(220);
  }, 20_000);

  it("returns 429 when requests to restaurant.html exceed the rate limit", async () => {
    const port = await freePort();
    const started = startProcess("serve.ts", {
      ...process.env,
      PORT: String(port),
      RATE_LIMIT_WINDOW_MS: "60000",
      RATE_LIMIT_MAX: "3"
    });
    child = started.child;
    const healthUrl = `http://127.0.0.1:${port}/healthcheck`;
    await waitForOk(healthUrl, child, started.output);

    const url = `http://127.0.0.1:${port}/restaurant.html`;
    const statuses: number[] = [];
    for (let i = 0; i < 4; i++) {
      const response = await fetch(url);
      statuses.push(response.status);
    }

    expect(statuses.slice(0, 3).every((status) => status !== 429)).toBe(true);
    expect(statuses[3]).toBe(429);

    const health = await fetch(healthUrl);
    expect(health.status).toBe(200);
  }, 20_000);

  it("does not sign a session cookie with a built-in secret", async () => {
    const port = await freePort();
    const env: NodeJS.ProcessEnv = { ...process.env, PORT: String(port) };
    delete env.SESSION_SECRET;
    const started = startProcess("restaurant-server/app.ts", env);
    child = started.child;
    const url = `http://127.0.0.1:${port}/healthcheck`;
    const response = await waitForOk(url, child, started.output);
    const setCookie = response.headers.get("set-cookie") ?? "";
    const logs = started.output();

    const appSource = readFileSync(
      path.join(repoRoot, "restaurant-server", "app.ts"),
      "utf8"
    );

    expect(response.status).toBe(200);
    expect(setCookie).not.toMatch(/connect\.sid/i);
    expect(logs).not.toContain("insecure-dev-secret");
    expect(logs).not.toContain("insecure development secret");
    expect(appSource).not.toContain("insecure-dev-secret");
    expect(appSource).not.toContain('from "express-session"');
  }, 20_000);
});
