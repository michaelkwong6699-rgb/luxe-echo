import { describe, expect, it } from "vitest";
import { findViolations } from "./brand-rules";

describe("brand rules", () => {
  it("flags replica vocabulary and other houses", () => {
    expect(findViolations("Mirror-quality bags")).toHaveLength(1);
    expect(findViolations("a 1:1 copy")).toHaveLength(1);
    expect(findViolations("fits Classic Flap Medium")).toHaveLength(1);
    expect(findViolations("same factories as Hermès")).toHaveLength(2);
    expect(findViolations("visit luxeecho.co today")).toHaveLength(1);
  });
  it("accepts house copy", () => {
    expect(findViolations("Crafted to resonate. hello@luxeecho.com")).toHaveLength(0);
    expect(findViolations("The Cadence Tote in full-grain calfskin")).toHaveLength(0);
  });
});
