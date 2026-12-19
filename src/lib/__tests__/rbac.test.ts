import { describe, expect, it } from "vitest";
import { can } from "../rbac";

describe("role matrix (DESIGN.md §9)", () => {
  it("gives the owner everything and the manager all but staff and settings", () => {
    for (const a of ["products", "orders", "settings", "staff", "qc"] as const) expect(can("owner", a)).toBe(true);
    expect(can("manager", "orders")).toBe(true);
    expect(can("manager", "staff")).toBe(false);
    expect(can("manager", "settings")).toBe(false);
  });

  it("keeps the narrower roles to their own work", () => {
    expect([can("ops", "products"), can("ops", "orders"), can("ops", "customers"), can("ops", "settings")]).toEqual([true, true, false, false]);
    expect([can("support", "orders.read"), can("support", "orders"), can("support", "customers"), can("support", "products")]).toEqual([true, false, true, false]);
    expect([can("warehouse", "qc"), can("warehouse", "shipping"), can("warehouse", "orders.read"), can("warehouse", "products")]).toEqual([true, true, false, false]);
    expect([can("content", "content"), can("content", "media"), can("content", "products"), can("content", "orders.read")]).toEqual([true, true, false, false]);
  });
});
