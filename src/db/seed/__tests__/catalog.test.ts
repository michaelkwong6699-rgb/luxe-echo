import { describe, expect, it } from "vitest";
import { SEED_PRODUCTS, qcChecklist, measurementsFor } from "../catalog";
import { toMinor } from "@/lib/currency";

describe("seed catalogue", () => {
  it("has exactly 40 products with unique slugs and titles", () => {
    expect(SEED_PRODUCTS).toHaveLength(40);
    expect(new Set(SEED_PRODUCTS.map((p) => p.slug)).size).toBe(40);
    expect(new Set(SEED_PRODUCTS.map((p) => p.title)).size).toBe(40);
  });
  it("respects the high-end price bands (DECISIONS.md D7)", () => {
    const bands = { bags: [120000n, 480000n], "ready-to-wear": [48000n, 280000n], footwear: [69000n, 165000n] } as const;
    for (const p of SEED_PRODUCTS) {
      const [lo, hi] = bands[p.category];
      const minor = toMinor(p.price);
      expect(minor >= lo && minor <= hi, `${p.slug} ${p.price}`).toBe(true);
    }
  });
  it("uses a 27-point inspection for every category", () => {
    for (const c of ["bags", "ready-to-wear", "footwear"] as const) expect(qcChecklist(c)).toHaveLength(27);
  });
  it("gives every product at least one colour and valid hex", () => {
    for (const p of SEED_PRODUCTS) {
      expect(p.colours.length).toBeGreaterThan(0);
      for (const c of p.colours) expect(c.hex).toMatch(/^[0-9a-f]{6}$/);
    }
  });
  it("produces measurements with units", () => {
    for (const p of SEED_PRODUCTS) expect(measurementsFor(p, p.sizes?.[0] ?? null)).toHaveProperty("unit");
  });
});
