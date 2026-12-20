import { describe, expect, it, vi } from "vitest";
import { buildEnvelope, parseDsn, reportError, scrub } from "./sentry";

describe("Sentry reporting", () => {
  it("parses a DSN into the envelope endpoint", () => {
    expect(parseDsn("https://abc123@o42.ingest.sentry.io/4507")).toMatchObject({ url: "https://o42.ingest.sentry.io/api/4507/envelope/", key: "abc123" });
    expect(parseDsn("https://k@sentry.example.com/prefix/12")).toMatchObject({ url: "https://sentry.example.com/prefix/api/12/envelope/" });
    expect(parseDsn("not a dsn")).toBeNull();
    expect(parseDsn("https://sentry.io/12")).toBeNull();
    expect(parseDsn(undefined)).toBeNull();
  });

  it("builds an envelope with the event, tags and a scrubbed context", () => {
    const dsn = parseDsn("https://abc@o1.ingest.sentry.io/9")!;
    const [head, item, payload] = buildEnvelope({ message: "checkout.failed", error: new TypeError("boom"), tags: { requestId: "req-1", empty: undefined }, extra: { password: "x", order: { token: "t", number: "LE-2612-0001" } } }, dsn).split("\n");
    expect(JSON.parse(head!)).toMatchObject({ dsn: dsn.raw });
    expect(JSON.parse(item!)).toEqual({ type: "event" });
    const ev = JSON.parse(payload!);
    expect(ev.exception.values[0]).toMatchObject({ type: "TypeError", value: "boom" });
    expect(ev.tags).toEqual({ requestId: "req-1" });
    expect(ev.extra).toEqual({ password: "[filtered]", order: { token: "[filtered]", number: "LE-2612-0001" } });
  });

  it("scrubs nested secrets and long strings", () => {
    expect(scrub({ Authorization: "Bearer x", list: [{ apiKey: "k" }], note: "a".repeat(3000) })).toEqual({ Authorization: "[filtered]", list: [{ apiKey: "[filtered]" }], note: "a".repeat(2000) });
  });

  it("sends nothing without a DSN and never throws", async () => {
    const f = vi.fn(async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    delete process.env.SENTRY_DSN;
    await reportError({ message: "x" }, f);
    expect(f).not.toHaveBeenCalled();
    process.env.SENTRY_DSN = "https://abc@o1.ingest.sentry.io/9";
    await expect(reportError({ message: "x" }, f)).resolves.toBeUndefined();
    expect(f).toHaveBeenCalledOnce();
    delete process.env.SENTRY_DSN;
  });
});
