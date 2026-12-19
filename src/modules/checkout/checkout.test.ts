import { describe, expect, it } from "vitest";
import { scoreRisk } from "./risk";
import { requiresThreeDS, taxMinor } from "./regions";
import { canTransition } from "../orders/state";

describe("risk score", () => {
  const base = { email: "a@example.com", shippingCountry: "US", billingCountry: "US", usdTotalMinor: 100_000n, isReturningCustomer: false, recentFailedPayments: 0 };
  it("is zero for an ordinary order", () => expect(scoreRisk(base).score).toBe(0));
  it("adds the documented weights and reaches review at 50", () => {
    const r = scoreRisk({ ...base, billingCountry: "GB", email: "x@mailinator.com", usdTotalMinor: 480_000n });
    expect(r.score).toBe(60);
    expect(r.flags).toEqual(["country_mismatch", "disposable_email", "high_value_new_customer"]);
  });
  it("does not flag high value for returning clients", () => {
    expect(scoreRisk({ ...base, usdTotalMinor: 480_000n, isReturningCustomer: true }).score).toBe(0);
  });
});

describe("tax and 3DS", () => {
  it("applies standard VAT for DDP destinations", () => {
    expect(taxMinor(320_000n, "DE")).toBe(60_800n);
    expect(taxMinor(320_000n, "US")).toBe(0n);
  });
  it("requires 3DS for the EU and above $3,000", () => {
    expect(requiresThreeDS("FR", 10_000n)).toBe(true);
    expect(requiresThreeDS("US", 300_000n)).toBe(false);
    expect(requiresThreeDS("US", 300_001n)).toBe(true);
  });
});

describe("order state machine", () => {
  it("allows the happy path and rejects skips", () => {
    expect(canTransition("awaiting_payment", "paid")).toBe(true);
    expect(canTransition("paid", "shipped")).toBe(false);
    expect(canTransition("paid", "cancelled")).toBe(false);
    expect(canTransition("pending", "cancelled")).toBe(true);
  });
});
