import { describe, expect, it } from "vitest";
import { discountMinor } from "./pricing";
import { toMinor } from "@/lib/currency";

describe("discountMinor", () => {
  it("applies percent and fixed codes, respecting minimum subtotal", () => {
    expect(discountMinor(320000n, { type: "percent", value: "10.00", minSubtotal: null }, toMinor)).toBe(32000n);
    expect(discountMinor(50000n, { type: "fixed", value: "100.00", minSubtotal: "1000.00" }, toMinor)).toBe(0n);
    expect(discountMinor(5000n, { type: "fixed", value: "100.00", minSubtotal: null }, toMinor)).toBe(5000n);
    expect(discountMinor(5000n, null, toMinor)).toBe(0n);
  });
});
