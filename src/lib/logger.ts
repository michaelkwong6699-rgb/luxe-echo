import { reportError } from "./observability/sentry";

type Level = "debug" | "info" | "warn" | "error";

/**
 * Minimal structured JSON logger. Every line can carry a requestId (DESIGN.md §10). Error lines are also
 * reported to Sentry when SENTRY_DSN is set, tagged with the requestId so the log line can be found.
 */
function log(level: Level, msg: string, fields: Record<string, unknown> = {}) {
  const printable = fields.err instanceof Error ? { ...fields, err: `${fields.err.name}: ${fields.err.message}`, stack: fields.err.stack?.split("\n").slice(1, 6).map((l) => l.trim()) } : fields;
  const line = JSON.stringify({ ts: new Date().toISOString(), level, msg, ...printable });
  if (level === "error" || level === "warn") console.error(line);
  else console.log(line);
  if (level === "error") {
    const { err, requestId, ...extra } = fields;
    void reportError({ message: msg, error: err instanceof Error ? err : undefined, tags: { requestId: typeof requestId === "string" ? requestId : undefined }, extra: { ...extra, ...(err !== undefined && !(err instanceof Error) && { err: String(err) }) } });
  }
}

export const logger = {
  debug: (msg: string, f?: Record<string, unknown>) => log("debug", msg, f),
  info: (msg: string, f?: Record<string, unknown>) => log("info", msg, f),
  warn: (msg: string, f?: Record<string, unknown>) => log("warn", msg, f),
  error: (msg: string, f?: Record<string, unknown>) => log("error", msg, f),
};
