/**
 * Block until the API healthcheck responds, so `pnpm start` does not serve
 * the UI before the API is up.
 */

async function waitForApi(): Promise<void> {
  const url =
    process.env.API_HEALTHCHECK ?? "http://localhost:1337/healthcheck";
  const timeoutMs = Number(process.env.API_HEALTHCHECK_TIMEOUT_MS) || 30_000;
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // API is not accepting connections yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }

  throw new Error(`Timed out waiting for ${url}`);
}

waitForApi().then(
  () => {
    process.exit(0);
  },
  (error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  }
);
