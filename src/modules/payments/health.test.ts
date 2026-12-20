import { describe, expect, it } from "vitest";
import { alertConfig, evaluate } from "./health";

describe("payment failure-rate alert", () => {
  const cfg = { threshold: 0.25, minAttempts: 10 };
  it("alerts only above the threshold with enough attempts", () => {
    expect(evaluate([{ provider: "stripe", total: 8, failed: 8 }], cfg).alert).toBe(false);
    expect(evaluate([{ provider: "stripe", total: 12, failed: 3 }], cfg).alert).toBe(false);
    expect(evaluate([{ provider: "stripe", total: 8, failed: 3 }, { provider: "paypal", total: 4, failed: 1 }], cfg)).toMatchObject({ total: 12, failed: 4, alert: true });
  });
  it("reads its settings from the environment, with safe defaults", () => {
    expect(alertConfig({})).toEqual({ threshold: 0.25, minAttempts: 10 });
    expect(alertConfig({ PAYMENT_ALERT_THRESHOLD: "0.4", PAYMENT_ALERT_MIN_ATTEMPTS: "20" })).toEqual({ threshold: 0.4, minAttempts: 20 });
    expect(alertConfig({ PAYMENT_ALERT_THRESHOLD: "5", PAYMENT_ALERT_MIN_ATTEMPTS: "-1" })).toEqual({ threshold: 0.25, minAttempts: 10 });
  });
});
