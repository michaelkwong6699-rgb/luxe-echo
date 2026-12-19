import { describe, expect, it } from "vitest";
import { assertSafeRuntime, isPublicSite, unsafeRuntimeSettings } from "../release-guard";

describe("release guard", () => {
  it("treats https on a real host (or no SITE_URL) as public", () => {
    expect(isPublicSite("https://luxeecho.com")).toBe(true);
    expect(isPublicSite("https://staging.luxeecho.com")).toBe(true);
    expect(isPublicSite(undefined)).toBe(true);
    expect(isPublicSite("http://localhost:3000")).toBe(false);
    expect(isPublicSite("https://shop.localhost")).toBe(false);
    expect(isPublicSite("http://staging.luxeecho.com")).toBe(false);
  });

  it("refuses to start a public site with the test payment provider on", () => {
    expect(unsafeRuntimeSettings({ SITE_URL: "https://luxeecho.com", PAYMENTS_TEST_MODE: "true" })).toHaveLength(1);
    expect(() => assertSafeRuntime({ SITE_URL: "https://luxeecho.com", PAYMENTS_TEST_MODE: "true" })).toThrow(/PAYMENTS_TEST_MODE/);
    expect(() => assertSafeRuntime({ SITE_URL: "https://luxeecho.com", PAYMENTS_TEST_MODE: "false" })).not.toThrow();
    expect(() => assertSafeRuntime({ SITE_URL: "http://localhost:3000", PAYMENTS_TEST_MODE: "true" })).not.toThrow();
  });
});
