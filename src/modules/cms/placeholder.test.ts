import { describe, expect, it } from "vitest";
import { PLACEHOLDER_KINDS, renderPlaceholderSvg, placeholderUrl, isHex } from "./placeholder";

describe("placeholder imagery", () => {
  it("renders a well-formed SVG for every kind", () => {
    for (const kind of PLACEHOLDER_KINDS) {
      const svg = renderPlaceholderSvg({ kind, color: "8a4b2a" });
      expect(svg.startsWith("<svg")).toBe(true);
      expect(svg.trim().endsWith("</svg>")).toBe(true);
      expect(svg).not.toMatch(/NaN|undefined/);
    }
  });
  it("builds stable URLs and validates hex", () => {
    expect(placeholderUrl({ kind: "tote", color: "#8A4B2A" })).toBe("/api/media/placeholder?k=tote&c=8a4b2a");
    expect(isHex("zzzzzz")).toBe(false);
  });
});
