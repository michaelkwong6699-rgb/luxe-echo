import { describe, expect, it } from "vitest";
import { base32Decode, base32Encode, otpauthUrl, totpAt, verifyTotp } from "../totp";

// RFC 6238 appendix B, SHA-1 seed "12345678901234567890"; we use the last 6 of the 8-digit values.
const SECRET = base32Encode(Buffer.from("12345678901234567890"));

describe("TOTP (RFC 6238)", () => {
  it("matches the RFC test vectors", () => {
    expect(SECRET).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
    expect(totpAt(SECRET, Math.floor(59 / 30))).toBe("287082");
    expect(totpAt(SECRET, Math.floor(1111111109 / 30))).toBe("081804");
    expect(totpAt(SECRET, Math.floor(1234567890 / 30))).toBe("005924");
    expect(totpAt(SECRET, Math.floor(2000000000 / 30))).toBe("279037");
  });

  it("round-trips base32 and ignores case, spaces and padding", () => {
    const raw = Buffer.from("luxe-echo-admin");
    expect(base32Decode(base32Encode(raw).toLowerCase().replace(/(.{4})/g, "$1 ") + "==")).toEqual(raw);
  });

  it("accepts the current step and one either side, nothing further", () => {
    const now = 1111111109_000;
    const step = Math.floor(now / 30_000);
    expect(verifyTotp(SECRET, totpAt(SECRET, step), { nowMs: now })).toBe(step);
    expect(verifyTotp(SECRET, totpAt(SECRET, step - 1), { nowMs: now })).toBe(step - 1);
    expect(verifyTotp(SECRET, totpAt(SECRET, step + 1), { nowMs: now })).toBe(step + 1);
    expect(verifyTotp(SECRET, totpAt(SECRET, step - 2), { nowMs: now })).toBeNull();
    expect(verifyTotp(SECRET, "12345", { nowMs: now })).toBeNull();
    expect(verifyTotp(SECRET, "abcdef", { nowMs: now })).toBeNull();
  });

  it("refuses a code from a step already used (replay)", () => {
    const now = 1111111109_000;
    const step = Math.floor(now / 30_000);
    expect(verifyTotp(SECRET, totpAt(SECRET, step), { nowMs: now, lastStep: step })).toBeNull();
    expect(verifyTotp(SECRET, totpAt(SECRET, step - 1), { nowMs: now, lastStep: step })).toBeNull();
    expect(verifyTotp(SECRET, totpAt(SECRET, step + 1), { nowMs: now, lastStep: step })).toBe(step + 1);
  });

  it("builds an otpauth URL authenticator apps understand", () => {
    const u = new URL(otpauthUrl(SECRET, "owner@luxeecho.test"));
    expect(u.protocol).toBe("otpauth:");
    expect(u.searchParams.get("secret")).toBe(SECRET);
    expect(u.searchParams.get("issuer")).toBe("Luxe Echo Admin");
  });
});
