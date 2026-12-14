import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, extname } from "node:path";
import { findViolations } from "./brand-rules";

const ROOTS = ["src", "public", "e2e"];
const EXT = new Set([".ts", ".tsx", ".json", ".css", ".svg", ".md", ".prisma", ".sql"]);

function* walk(dir: string): Generator<string> {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* walk(p);
    else if (EXT.has(extname(p))) yield p;
  }
}

let failures = 0;
for (const root of ROOTS) {
  try {
    statSync(root);
  } catch {
    continue;
  }
  for (const file of walk(root)) {
    for (const v of findViolations(readFileSync(file, "utf8"))) {
      failures++;
      console.error(`${file}:${v.line}  "${v.match}"  — ${v.reason}`);
    }
  }
}
if (failures) {
  console.error(`\nlint:brand failed with ${failures} violation(s).`);
  process.exit(1);
}
console.log("lint:brand ✓ no violations");
