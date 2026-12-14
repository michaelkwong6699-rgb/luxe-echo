import { describe, expect, it } from "vitest";
import { formatMoney, fromMinor, toMinor } from "../currency";

describe("money", () => {
  it("round-trips decimal strings through minor units without floats", () => {
    expect(toMinor("3200.00")).toBe(320000n);
    expect(toMinor("0.1")).toBe(10n);
    expect(fromMinor(toMinor("1234.5"))).toBe("1234.50");
    expect(fromMinor(-5n)).toBe("-0.05");
  });
  it("rejects more than two decimals and garbage", () => {
    expect(() => toMinor("1.234")).toThrow();
    expect(() => toMinor("abc")).toThrow();
  });
  it("formats whole amounts without decimals", () => {
    expect(formatMoney("3200.00", "USD", "en")).toBe("$3,200");
    expect(formatMoney("690.50", "USD", "en")).toBe("$690.50");
    expect(formatMoney("2800.00", "EUR", "de").replace(/\s/g, " ")).toBe("2.800 €");
  });
});
