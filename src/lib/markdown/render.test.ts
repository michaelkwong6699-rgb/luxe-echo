import { describe, expect, it } from "vitest";
import { fillPlaceholders, renderMarkdown } from "./render";

describe("renderMarkdown", () => {
  it("renders headings, lists, emphasis and returns the title separately", () => {
    const r = renderMarkdown("# Terms\n\nIntro **bold** and *soft*.\n\n## Orders\n\n- one\n- two\n\n1. first\n2. second");
    expect(r.title).toBe("Terms");
    expect(r.html).toContain("<p>Intro <strong>bold</strong> and <em>soft</em>.</p>");
    expect(r.html).toContain('<h2 id="orders">Orders</h2>');
    expect(r.html).toContain("<ul><li>one</li><li>two</li></ul>");
    expect(r.html).toContain("<ol><li>first</li><li>second</li></ol>");
    expect(r.headings).toEqual([{ level: 2, text: "Orders", id: "orders" }]);
  });

  it("escapes HTML and drops unsafe links", () => {
    const r = renderMarkdown('<script>alert(1)</script> [x](javascript:alert(1)) [y](//evil.test) [ok](https://luxeecho.com/a?b=1&c=2) [p](/en/client-care) [m](mailto:care@luxeecho.com)');
    expect(r.html).not.toContain("<script");
    expect(r.html).toContain("&lt;script&gt;");
    expect(r.html).not.toContain("javascript:");
    expect(r.html).not.toContain('href="//evil');
    expect(r.html).toContain('<a href="https://luxeecho.com/a?b=1&amp;c=2">ok</a>');
    expect(r.html).toContain('<a href="/en/client-care">p</a>');
    expect(r.html).toContain('<a href="mailto:care@luxeecho.com">m</a>');
  });

  it("keeps heading ids unique", () => {
    const r = renderMarkdown("## Returns\n\n## Returns");
    expect(r.headings.map((h) => h.id)).toEqual(["returns", "returns-2"]);
  });
});

describe("fillPlaceholders", () => {
  it("fills known keys and leaves unknown ones visible", () => {
    expect(fillPlaceholders("{{brand}} — {{legal.vat}} {{nope}}", { brand: "Luxe Echo", "legal.vat": "DE123" })).toBe("Luxe Echo — DE123 {{nope}}");
  });
});
