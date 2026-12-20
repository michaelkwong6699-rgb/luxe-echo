import { afterEach, describe, expect, it, vi } from "vitest";
import { verifyTurnstile } from "./turnstile";

const reply = (body: unknown) => vi.fn(async () => new Response(JSON.stringify(body))) as unknown as typeof fetch;

describe("Turnstile", () => {
  afterEach(() => {
    delete process.env.TURNSTILE_SECRET_KEY;
  });

  it("is off without a secret", async () => {
    expect(await verifyTurnstile(null, null, reply({ success: false }))).toBe(true);
  });

  it("requires a token and Cloudflare's success when on", async () => {
    process.env.TURNSTILE_SECRET_KEY = "secret";
    expect(await verifyTurnstile(null, "1.2.3.4", reply({ success: true }))).toBe(false);
    expect(await verifyTurnstile("tok", "1.2.3.4", reply({ success: false, "error-codes": ["invalid-input-response"] }))).toBe(false);
    const ok = reply({ success: true });
    expect(await verifyTurnstile("tok", "1.2.3.4", ok)).toBe(true);
    const body = (ok as unknown as { mock: { calls: [string, { body: URLSearchParams }][] } }).mock.calls[0]![1].body;
    expect(body.get("secret")).toBe("secret");
    expect(body.get("response")).toBe("tok");
    expect(body.get("remoteip")).toBe("1.2.3.4");
  });

  it("lets requests through when Cloudflare cannot be reached", async () => {
    process.env.TURNSTILE_SECRET_KEY = "secret";
    const down = vi.fn(async () => {
      throw new Error("network");
    }) as unknown as typeof fetch;
    expect(await verifyTurnstile("tok", null, down)).toBe(true);
  });
});
