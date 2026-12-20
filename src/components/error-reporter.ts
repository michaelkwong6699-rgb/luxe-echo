"use client";

/**
 * Sends a browser error to /api/v1/client-errors, which forwards it to Sentry (DESIGN.md §10: front end).
 * At most five reports per page view, and never the same message twice.
 */
const sent = new Set<string>();

export function reportClientError(error: unknown, extra: { digest?: string } = {}) {
  if (typeof window === "undefined" || sent.size >= 5) return;
  const e = error instanceof Error ? error : new Error(String(error));
  const key = `${e.name}:${e.message}`;
  if (sent.has(key)) return;
  sent.add(key);
  const body = JSON.stringify({ message: e.message.slice(0, 500), name: e.name, stack: e.stack?.slice(0, 8000), url: location.href.split("?")[0], digest: extra.digest });
  try {
    if (!navigator.sendBeacon?.("/api/v1/client-errors", new Blob([body], { type: "application/json" }))) {
      void fetch("/api/v1/client-errors", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true });
    }
  } catch {
    // Nothing more to do in the browser.
  }
}
