/**
 * Brand-originality guard (DESIGN.md §0.9, §14; DECISIONS.md D13).
 * Fails when shipped code, data or copy uses replica vocabulary, names other houses,
 * or carries a misspelled brand constant.
 */
export const FORBIDDEN_PATTERNS: { pattern: RegExp; reason: string }[] = [
  { pattern: /\breplicas?\b/i, reason: "replica vocabulary" },
  { pattern: /\bmirror[- ]?(quality|grade)\b/i, reason: "replica vocabulary" },
  { pattern: /\b1\s*:\s*1\b/, reason: "replica vocabulary" },
  { pattern: /\bdupes?\b/i, reason: "replica vocabulary" },
  { pattern: /\bsame factor(y|ies)\b/i, reason: "replica vocabulary" },
  { pattern: /\binspired by\b/i, reason: "implies copying another house" },
  { pattern: /\bbrandRef\b|\bbrand_ref\b/, reason: "removed field (D2)" },
  { pattern: /\bluxeecho\.co\b(?!m)/i, reason: "misspelled domain" },
  { pattern: /\bMirrorvault\b/i, reason: "wrong brand name" },
  {
    pattern:
      /\b(Chanel|Herm[eè]s|Louis Vuitton|Gucci|Prada|Dior|Fendi|Celine|C[eé]line|Bottega Veneta|Saint Laurent|YSL|Balenciaga|Loewe|Givenchy|Valentino|Burberry|Goyard|Miu Miu|Moynat|Delvaux|The Row|Loro Piana|Brunello Cucinelli)\b/i,
    reason: "names another house",
  },
  {
    pattern: /\b(Birkin|Kelly bag|Classic Flap|Speedy|Neverfull|Lady Dior|Peekaboo|Jackie 1961|Puzzle bag|Cassette bag|Baguette bag|Saddle bag|Antigona|Le Pliage)\b/i,
    reason: "names another house's signature model",
  },
];

export function findViolations(text: string): { line: number; match: string; reason: string }[] {
  const out: { line: number; match: string; reason: string }[] = [];
  text.split("\n").forEach((line, i) => {
    for (const { pattern, reason } of FORBIDDEN_PATTERNS) {
      const m = pattern.exec(line);
      if (m) out.push({ line: i + 1, match: m[0], reason });
    }
  });
  return out;
}
