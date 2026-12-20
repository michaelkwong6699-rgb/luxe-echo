import type { Instrumentation } from "next";

/** Runs once when the Next.js server starts. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { exitIfUnsafeRuntime } = await import("./lib/release-guard");
  exitIfUnsafeRuntime();
}

/** Unhandled errors while rendering pages and running route handlers (DESIGN.md §10: Sentry, back end). */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { logger } = await import("./lib/logger");
  const e = err as Error & { digest?: string };
  const requestId = (request.headers["x-request-id"] as string | undefined) ?? undefined;
  logger.error("request.unhandled", { err: e, requestId, digest: e.digest, path: request.path, method: request.method, route: context.routePath, kind: context.routeType });
};
