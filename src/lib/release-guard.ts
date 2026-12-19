/**
 * Safety checks for public deployments (staging and production). A site counts as public when SITE_URL
 * is https on a real host name; unset SITE_URL means the production default, so it is public too.
 */
export function isPublicSite(siteUrl: string | undefined = process.env.SITE_URL): boolean {
  try {
    const u = new URL(siteUrl ?? "https://luxeecho.com");
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname) || /\.(localhost|test|local)$/.test(u.hostname);
    return u.protocol === "https:" && !local;
  } catch {
    return true;
  }
}

/** Settings that must never reach a public site. */
export function unsafeRuntimeSettings(env: Record<string, string | undefined> = process.env): string[] {
  if (!isPublicSite(env.SITE_URL)) return [];
  const problems: string[] = [];
  if (env.PAYMENTS_TEST_MODE === "true") problems.push("PAYMENTS_TEST_MODE=true: the local test payment provider must be off on staging and production.");
  return problems;
}

/** Called when the web server and the worker start: refuses to run with unsafe settings on a public site. */
export function assertSafeRuntime(env: Record<string, string | undefined> = process.env): void {
  const problems = unsafeRuntimeSettings(env);
  if (problems.length) throw new Error(`Refusing to start: ${problems.join(" ")}`);
}

/** Web server start-up: log the reason and stop, so a misconfigured deploy fails its health check instead of serving. */
export function exitIfUnsafeRuntime(): void {
  try {
    assertSafeRuntime();
  } catch (err) {
    console.error(String(err));
    process.exit(1);
  }
}
