import { describe, expect, it } from "vitest";
import { withFallback, TODO } from "../i18n/fallback";
import en from "@/messages/en.json";
import de from "@/messages/de.json";

describe("i18n fallback", () => {
  it("replaces TODO_TRANSLATE and missing keys with English", () => {
    const merged = withFallback({ a: "A", n: { b: "B", c: "C" } }, { a: TODO, n: { b: "Bé" } });
    expect(merged).toEqual({ a: "A", n: { b: "Bé", c: "C" } });
  });
  it("non-English files mirror the English key structure", () => {
    const keys = (o: object, p = ""): string[] =>
      Object.entries(o).flatMap(([k, v]) => (typeof v === "object" ? keys(v, `${p}${k}.`) : [`${p}${k}`]));
    expect(keys(de).sort()).toEqual(keys(en).sort());
  });
});
