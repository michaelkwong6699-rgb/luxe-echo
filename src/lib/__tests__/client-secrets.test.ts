import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/** DESIGN.md §10: keys stay on the server. Client components must never read the environment. */
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = path.join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx)$/.test(f) ? [p] : [];
  });
}

describe("secrets stay on the server", () => {
  it("no client component reads process.env, and nothing is exposed as NEXT_PUBLIC_", () => {
    const offenders = files(path.resolve(__dirname, "../.."))
      .filter((f) => !f.includes("__tests__"))
      .filter((f) => {
        const src = readFileSync(f, "utf8");
        return /NEXT_PUBLIC_/.test(src) || (/^["']use client["']/m.test(src) && /process\.env/.test(src));
      });
    expect(offenders).toEqual([]);
  });
});
