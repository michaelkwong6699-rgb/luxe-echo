/** Runs once when the Next.js server starts. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { exitIfUnsafeRuntime } = await import("./lib/release-guard");
  exitIfUnsafeRuntime();
}
