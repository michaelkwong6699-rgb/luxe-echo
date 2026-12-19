import { describe, expect, it } from "vitest";
import { shippedQuantities } from "./admin";

describe("split shipments", () => {
  const items = [{ id: "a", quantity: 2 }, { id: "b", quantity: 1 }];
  it("adds up partial shipments per item", () => {
    const s = shippedQuantities(items, [{ items: [{ orderItemId: "a", quantity: 1 }] }, { items: [{ orderItemId: "a", quantity: 1 }, { orderItemId: "b", quantity: 1 }] }]);
    expect(Object.fromEntries(s)).toEqual({ a: 2, b: 1 });
  });
  it("treats a shipment without an item list as the whole order", () => {
    expect(Object.fromEntries(shippedQuantities(items, [{ items: null }]))).toEqual({ a: 2, b: 1 });
  });
  it("starts at zero", () => expect(Object.fromEntries(shippedQuantities(items, []))).toEqual({ a: 0, b: 0 }));
});
