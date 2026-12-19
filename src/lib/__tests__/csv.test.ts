import { describe, expect, it } from "vitest";
import { csvRecords, parseCsv, toCsv } from "../csv";

describe("CSV", () => {
  it("quotes commas, quotes and line breaks, and reads them back unchanged", () => {
    const rows = [["a,b", 'say "hi"', "line1\nline2", "", "plain"], ["1250.00", "-5", "x\r\ny", "ünïcødé", "  spaced  "]];
    const text = toCsv(["c1", "c2", "c3", "c4", "c5"], rows);
    expect(parseCsv(text)).toEqual([["c1", "c2", "c3", "c4", "c5"], ...rows]);
  });

  it("neutralises spreadsheet formulas and restores them on import", () => {
    const text = toCsv(["v"], [["=HYPERLINK(\"x\")"], ["+1 555"], ["@sum"], ["-12.50"]]);
    expect(text).toContain("'=HYPERLINK");
    expect(text).toContain("'+1 555");
    expect(text).not.toContain("'-12.50");
    expect(csvRecords(text).records.map((r) => r.v)).toEqual(['=HYPERLINK("x")', "+1 555", "@sum", "-12.50"]);
  });

  it("ignores a byte order mark and blank lines, and keys rows by header", () => {
    const { header, records } = csvRecords("\uFEFFemail,name\r\na@x.test,Ada\r\n\r\nb@x.test,\r\n");
    expect(header).toEqual(["email", "name"]);
    expect(records).toEqual([{ email: "a@x.test", name: "Ada" }, { email: "b@x.test", name: "" }]);
  });

  it("rejects a file that ends inside a quoted field", () => {
    expect(() => parseCsv('a,"open\n')).toThrow();
  });
});
