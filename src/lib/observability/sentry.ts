/**
 * Error reporting to Sentry (DESIGN.md §10) through its HTTP envelope API, without the SDK: the SDK would
 * add tens of kilobytes to every page and the DSN would have to be public. Server errors are sent from
 * here; browser errors are posted to /api/v1/client-errors and forwarded with platform "javascript".
 * Without SENTRY_DSN nothing is sent. Reporting never throws and never delays the request by more than 3 s.
 */
interface Dsn {
  url: string;
  key: string;
  raw: string;
}

export function parseDsn(dsn: string | undefined): Dsn | null {
  if (!dsn) return null;
  try {
    const u = new URL(dsn);
    const project = u.pathname.replace(/^\/+|\/+$/g, "");
    if (!u.username || !project || !/^\d+$/.test(project.split("/").pop()!)) return null;
    const prefix = project.split("/").slice(0, -1).join("/");
    return { url: `${u.protocol}//${u.host}/${prefix ? `${prefix}/` : ""}api/${project.split("/").pop()}/envelope/`, key: u.username, raw: dsn };
  } catch {
    return null;
  }
}

export interface ReportInput {
  message: string;
  error?: unknown;
  level?: "error" | "warning";
  platform?: "node" | "javascript";
  tags?: Record<string, string | undefined>;
  extra?: Record<string, unknown>;
  /** Browser stack as text, for client errors. */
  stack?: string;
  url?: string;
}

const SECRET_KEYS = /pass(word)?|secret|token|authorization|cookie|key|card|iban/i;

/** Drops values whose names look sensitive, so a report never carries credentials. */
export function scrub(v: unknown, depth = 0): unknown {
  if (depth > 4 || v == null) return v;
  if (Array.isArray(v)) return v.slice(0, 20).map((x) => scrub(x, depth + 1));
  if (typeof v === "object") return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, SECRET_KEYS.test(k) ? "[filtered]" : scrub(x, depth + 1)]));
  return typeof v === "string" ? v.slice(0, 2000) : v;
}

export function buildEnvelope(input: ReportInput, dsn: Dsn, now = new Date()): string {
  const eventId = crypto.randomUUID().replace(/-/g, "");
  const err = input.error instanceof Error ? input.error : null;
  const stack = input.stack ?? err?.stack;
  const event = {
    event_id: eventId,
    timestamp: now.getTime() / 1000,
    platform: input.platform ?? "node",
    level: input.level ?? "error",
    environment: process.env.SENTRY_ENVIRONMENT ?? process.env.NODE_ENV ?? "development",
    release: process.env.APP_VERSION,
    server_name: input.platform === "javascript" ? undefined : "luxe-echo",
    message: { formatted: input.message.slice(0, 500) },
    exception: err || stack ? { values: [{ type: err?.name ?? "Error", value: (err?.message ?? input.message).slice(0, 1000), stacktrace: stack ? { frames: frames(stack) } : undefined }] } : undefined,
    tags: Object.fromEntries(Object.entries(input.tags ?? {}).filter(([, v]) => v)),
    extra: scrub(input.extra ?? {}),
    request: input.url ? { url: input.url } : undefined,
  };
  return [JSON.stringify({ event_id: eventId, sent_at: now.toISOString(), dsn: dsn.raw }), JSON.stringify({ type: "event" }), JSON.stringify(event)].join("\n");
}

/** Sentry wants frames oldest first; we keep the function and location text of each line. */
function frames(stack: string) {
  return stack
    .split("\n")
    .slice(1, 40)
    .map((l) => l.trim().replace(/^at\s+/, ""))
    .filter(Boolean)
    .reverse()
    .map((l) => {
      const m = /^(.*?)\s*\(?((?:[a-z]+:)?\/?[^():]+):(\d+):(\d+)\)?$/.exec(l);
      return m ? { function: m[1] || "?", filename: m[2], lineno: Number(m[3]), colno: Number(m[4]) } : { function: l.slice(0, 200) };
    });
}

export async function reportError(input: ReportInput, fetchImpl: typeof fetch = fetch): Promise<void> {
  const dsn = parseDsn(process.env.SENTRY_DSN);
  if (!dsn) return;
  try {
    await fetchImpl(dsn.url, {
      method: "POST",
      headers: { "Content-Type": "application/x-sentry-envelope", "X-Sentry-Auth": `Sentry sentry_version=7, sentry_client=luxe-echo/1.0, sentry_key=${dsn.key}` },
      body: buildEnvelope(input, dsn),
      signal: AbortSignal.timeout(3000),
    });
  } catch {
    // Reporting must never break the request; the structured log line remains.
  }
}
