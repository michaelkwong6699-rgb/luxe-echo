import { describe, expect, it, vi, afterEach } from "vitest";
import { clientIpFrom, ipAllowed, validAllowlistEntry } from "../ip";

afterEach(() => vi.unstubAllEnvs());

describe("admin IP allowlist", () => {
  it("allows everyone when the list is empty", () => {
    expect(ipAllowed("198.51.100.7", [])).toBe(true);
    expect(ipAllowed(null, [])).toBe(true);
  });

  it("matches exact addresses, IPv4 ranges and IPv4-mapped IPv6", () => {
    const list = ["203.0.113.10", "198.51.100.0/24", "2001:db8::1"];
    expect(ipAllowed("203.0.113.10", list)).toBe(true);
    expect(ipAllowed("203.0.113.11", list)).toBe(false);
    expect(ipAllowed("198.51.100.254", list)).toBe(true);
    expect(ipAllowed("198.51.101.1", list)).toBe(false);
    expect(ipAllowed("::ffff:198.51.100.9", list)).toBe(true);
    expect(ipAllowed("2001:db8::1", list)).toBe(true);
    expect(ipAllowed(null, list)).toBe(false);
    expect(ipAllowed("10.1.2.3", ["0.0.0.0/0"])).toBe(true);
  });

  it("validates entries", () => {
    for (const ok of ["10.0.0.1", "10.0.0.0/8", "2001:db8::1", "0.0.0.0/0"]) expect(validAllowlistEntry(ok)).toBe(true);
    for (const bad of ["nope", "10.0.0.0/33", "10.0.0/8", "2001:db8::/32", "1.2.3.4/8/1", ""]) expect(validAllowlistEntry(bad)).toBe(false);
  });

  it("reads the client address from the configured header first", () => {
    const h = new Headers({ "x-forwarded-for": "203.0.113.5, 10.0.0.1", "cf-connecting-ip": "198.51.100.3" });
    expect(clientIpFrom(h)).toBe("203.0.113.5");
    vi.stubEnv("CLIENT_IP_HEADER", "cf-connecting-ip");
    expect(clientIpFrom(h)).toBe("198.51.100.3");
  });
});
