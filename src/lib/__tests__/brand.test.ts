import { describe, expect, it } from "vitest";
import { BRAND, formatOrderNumber } from "../brand";

describe("brand constants", () => {
  it("formats order numbers as LE-YYMM-NNNN", () => {
    expect(formatOrderNumber(new Date(Date.UTC(2024, 11, 3)), 1)).toBe("LE-2412-0001");
    expect(formatOrderNumber(new Date(Date.UTC(2026, 0, 31)), 9999)).toBe("LE-2601-9999");
  });
  it("rejects out-of-range sequences", () => {
    expect(() => formatOrderNumber(new Date(), 0)).toThrow(RangeError);
    expect(() => formatOrderNumber(new Date(), 10000)).toThrow(RangeError);
  });
  it("keeps the statement descriptor within 11 characters", () => {
    expect(BRAND.statementDescriptor.length).toBeLessThanOrEqual(11);
  });
});
