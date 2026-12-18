import { describe, expect, it } from "vitest";
import { applyListing, listingQuerySchema, listingUrl, toSearchParams, type ListingItem } from "./listing";

const v = (size: string | null, color: string, price: number, stock = 1) => ({
  size, color, colorHex: "#000000", priceMinor: BigInt(price * 100), stock,
});
const items: ListingItem<string>[] = [
  { id: "a", category: "bags", publishedAt: 3, position: 0, card: "A", variants: [v(null, "Ink", 3200), v(null, "Cognac", 3200, 0)] },
  { id: "b", category: "bags", publishedAt: 1, position: 1, card: "B", variants: [v(null, "Ink", 1200)] },
  { id: "c", category: "footwear", publishedAt: 2, position: 2, card: "C", variants: [v("38", "Ink", 890, 0), v("40", "Oxblood", 890)] },
];
const q = (raw: Record<string, string | undefined>) => listingQuerySchema.parse(raw);

describe("listing", () => {
  it("parses URL params defensively", () => {
    const parsed = q({ category: "bags,footwear", price: "bogus,1000-2000", sort: "nope", page: "-3" });
    expect(parsed.category).toEqual(["bags", "footwear"]);
    expect(parsed.price).toEqual(["1000-2000"]);
    expect(parsed.sort).toBe("featured");
    expect(parsed.page).toBe(1);
  });

  it("filters by category, colour and stock together at variant level", () => {
    const r = applyListing(items, q({ color: "Cognac", inStock: "1" }));
    expect(r.total).toBe(0); // the only Cognac variant is sold out
    expect(applyListing(items, q({ color: "Ink", inStock: "1" })).items).toEqual(
      expect.arrayContaining([expect.objectContaining({ id: "a" }), expect.objectContaining({ id: "b" })]),
    );
  });

  it("sorts by price and recency", () => {
    expect(applyListing(items, q({ sort: "price-asc" })).items.map((i) => i.id)).toEqual(["c", "b", "a"]);
    expect(applyListing(items, q({ sort: "newest" })).items.map((i) => i.id)).toEqual(["a", "c", "b"]);
  });

  it("computes facet counts excluding the facet's own filter", () => {
    const r = applyListing(items, q({ category: "bags" }));
    expect(r.facets.category).toEqual(expect.arrayContaining([{ value: "bags", count: 2 }, { value: "footwear", count: 1 }]));
    expect(r.facets.color.find((c) => c.value === "Ink")?.count).toBe(2);
    expect(r.facets.price.map((p) => p.value)).toEqual(["1000-2000", "3000-plus"]);
  });

  it("round-trips to URL params without defaults", () => {
    expect(toSearchParams(q({ size: "38", sort: "featured", page: "1" })).toString()).toBe("size=38");
  });
});

describe("listingUrl", () => {
  it("adds the locale once and drops default values", () => {
    expect(listingUrl("en", "/collections/bags", { color: ["Ink"], sort: "featured", page: 1 })).toBe("/en/collections/bags?color=Ink");
    expect(listingUrl("de", "/de/collections/bags", { sort: "price-asc", page: 2 })).toBe("/de/collections/bags?sort=price-asc&page=2");
    expect(listingUrl("fr", "/collections/all", {})).toBe("/fr/collections/all");
  });
});
