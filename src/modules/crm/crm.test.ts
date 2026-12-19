import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { compileRules, describeRules, rulesSchema, segmentWhere, type RuleGroup } from "./rules";
import { classifyRfm, usdMinor } from "./rfm";
import { personalise, renderCampaign } from "./blocks";
import { buildIcs } from "./ics";
import { addDays, formatWhen, zonedDate, zonedToUtc } from "./time";
import { DEFAULT_AVAILABILITY, slotStarts } from "./appointments";
import { parseRef, renderMacro, slaDue, startingPriority, stripQuoted, ticketKey, verifyTicketKey } from "./tickets";
import { parseWhatsAppWebhook, verifyWhatsAppSignature } from "./whatsapp";
import { readUnsubscribeToken, unsubscribeToken } from "@/lib/security/sign";
import { sourceFromRequest } from "@/lib/http/source";

const now = new Date("2026-12-20T12:00:00Z");

describe("segment rules", () => {
  it("compiles nested AND/OR groups to a Prisma where", () => {
    const rules: RuleGroup = { combinator: "and", rules: [{ field: "rfm_segment", op: "is", value: "champion" }, { combinator: "or", rules: [{ field: "country", op: "is", value: "de" }, { field: "tag", op: "has", value: "VIP" }] }] };
    expect(compileRules(rules, now)).toEqual({
      AND: [
        { rfmSegment: "champion" },
        { OR: [{ OR: [{ addresses: { some: { country: "DE" } } }, { orders: { some: { shippingAddress: { path: ["country"], equals: "DE" } } } }] }, { tags: { has: "vip" } }] },
      ],
    });
  });
  it("an empty group matches every live client", () => {
    expect(compileRules({ combinator: "and", rules: [] })).toEqual({});
    expect(segmentWhere({ combinator: "or", rules: [] })).toEqual({ AND: [{ deletedAt: null }, {}] });
  });
  it("days since last order: at least N means ordered, but not recently", () => {
    const w = compileRules({ combinator: "and", rules: [{ field: "days_since_last_order", op: "gte", value: 90 }] }, now) as { AND: [{ AND: unknown[] }] };
    const cutoff = new Date(now.getTime() - 90 * 86_400_000);
    expect(JSON.stringify(w)).toContain(cutoff.toISOString());
    expect(JSON.stringify(w)).toContain('"none"');
  });
  it("negates with NOT for is_not and has_not", () => {
    expect(compileRules({ combinator: "and", rules: [{ field: "locale", op: "is_not", value: "de" }] })).toEqual({ AND: [{ NOT: { locale: "de" } }] });
    expect(compileRules({ combinator: "and", rules: [{ field: "rfm_segment", op: "is_not", value: "new" }] })).toEqual({ AND: [{ OR: [{ rfmSegment: { not: "new" } }, { rfmSegment: null }] }] });
  });
  it("rejects operators that do not fit the field, wrong value types and deep nesting", () => {
    expect(rulesSchema.safeParse({ combinator: "and", rules: [{ field: "lifetime_value", op: "has", value: 3 }] }).success).toBe(false);
    expect(rulesSchema.safeParse({ combinator: "and", rules: [{ field: "order_count", op: "gte", value: "three" }] }).success).toBe(false);
    expect(rulesSchema.safeParse({ combinator: "and", rules: [{ field: "rfm_segment", op: "is", value: "whale" }] }).success).toBe(false);
    const deep = { combinator: "and", rules: [{ combinator: "and", rules: [{ combinator: "and", rules: [{ combinator: "and", rules: [] }] }] }] };
    expect(rulesSchema.safeParse(deep).success).toBe(false);
    expect(rulesSchema.safeParse({ combinator: "and", rules: Array(31).fill({ field: "order_count", op: "gte", value: 1 }) }).success).toBe(false);
  });
  it("describes rules in plain English", () => {
    expect(describeRules({ combinator: "and", rules: [{ field: "order_count", op: "gte", value: 2 }, { field: "accepts_marketing", op: "is", value: true }] })).toBe("Orders at least 2 AND Accepts marketing is yes");
    expect(describeRules({ combinator: "and", rules: [] })).toBe("All clients");
  });
});

describe("RFM", () => {
  it("classifies clients", () => {
    expect(classifyRfm(null, 0, 0)).toBeNull();
    expect(classifyRfm(30, 1, 1200)).toBe("new");
    expect(classifyRfm(30, 3, 4000)).toBe("champion");
    expect(classifyRfm(100, 1, 12_000)).toBe("champion");
    expect(classifyRfm(200, 2, 3000)).toBe("loyal");
    expect(classifyRfm(300, 1, 1500)).toBe("at_risk");
    expect(classifyRfm(500, 4, 9000)).toBe("hibernating");
  });
  it("converts to USD minor units", () => {
    expect(usdMinor("100.00", "USD", {})).toBe(10_000n);
    expect(usdMinor("92.00", "EUR", { EUR: "0.92" })).toBe(10_000n);
    expect(usdMinor("50.00", "JPY", {})).toBe(0n);
  });
});

describe("campaign blocks", () => {
  const products = new Map([["coda-clutch", { slug: "coda-clutch", title: "Coda Clutch", subtitle: "Evening clutch", price: "1450.00", currency: "USD", imageUrl: "/api/media/placeholder?x=1" }]]);
  const base = { subject: "New from the atelier, {{first_name|dear client}}", products, blocks: [
    { type: "heading" as const, text: "For you, {{first_name}}" },
    { type: "text" as const, text: "A <b>quiet</b> piece.\n\nSee [the clutch](/en/products/coda-clutch)." },
    { type: "product" as const, slug: "coda-clutch" },
    { type: "product" as const, slug: "missing" },
    { type: "button" as const, label: "Discover", url: "https://example.com/x" },
  ] };
  it("personalises with a fallback", () => {
    expect(personalise("Dear {{first_name|client}},", null)).toBe("Dear client,");
    expect(personalise("Dear {{ first_name }},", "Ada")).toBe("Dear Ada,");
  });
  it("escapes text, rewrites every link and skips unknown products", () => {
    const seen: string[] = [];
    const r = renderCampaign({ ...base, firstName: "Ada", link: (u) => (seen.push(u), `T(${u})`) });
    expect(r.subject).toBe("New from the atelier, Ada");
    expect(r.html).toContain("&lt;b&gt;quiet&lt;/b&gt;");
    expect(r.html).not.toContain("<b>quiet</b>");
    expect(seen).toContain("https://luxeecho.com/en/products/coda-clutch");
    expect(seen).toContain("https://example.com/x");
    expect(r.html).not.toContain('href="https://example.com/x"');
    expect(r.html.match(/Coda Clutch/g)!.length).toBeGreaterThanOrEqual(1);
    expect(r.text).toContain("Coda Clutch — $1,450");
  });
  it("adds the unsubscribe link and RFC 8058 headers", () => {
    const r = renderCampaign({ ...base, unsubscribeUrl: "https://luxeecho.com/en/unsubscribe?t=a", oneClickUrl: "https://luxeecho.com/api/v1/unsubscribe?t=a", openPixelUrl: "https://luxeecho.com/api/v1/t/o/abc" });
    expect(r.headers?.["List-Unsubscribe"]).toBe("<https://luxeecho.com/api/v1/unsubscribe?t=a>, <mailto:care@luxeecho.com?subject=unsubscribe>");
    expect(r.headers?.["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    expect(r.html).toContain("Unsubscribe");
    expect(r.html).toContain("/api/v1/t/o/abc");
  });
});

describe("calendar invitation", () => {
  it("builds a valid, folded iCalendar event", () => {
    const ics = buildIcs({ uid: "a@luxeecho.com", sequence: 2, method: "REQUEST", start: new Date("2026-12-22T14:00:00Z"), durationMin: 30, summary: "Client Care; fit, sizing", description: "Line one\nLine two " + "x".repeat(120), url: "https://meet.example.com/abc", attendee: { email: "ada@example.com", name: "Ada" }, stamp: now });
    expect(ics).toContain("DTSTART:20261222T140000Z\r\n");
    expect(ics).toContain("DTEND:20261222T143000Z\r\n");
    expect(ics).toContain("SEQUENCE:2");
    expect(ics).toContain("SUMMARY:Client Care\\; fit\\, sizing");
    expect(ics).toContain("METHOD:REQUEST");
    for (const line of ics.split("\r\n")) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
    expect(ics.replace(/\r\n /g, "")).toContain("Line one\\nLine two " + "x".repeat(120));
  });
  it("marks a cancellation", () => {
    const ics = buildIcs({ uid: "a", sequence: 3, method: "CANCEL", start: now, durationMin: 30, summary: "s", description: "d", attendee: { email: "a@b.c" } });
    expect(ics).toContain("STATUS:CANCELLED");
  });
});

describe("time zones and slots", () => {
  it("converts wall-clock time in a zone to UTC, across daylight saving", () => {
    expect(zonedToUtc("2026-12-22", "10:00", "Europe/Paris").toISOString()).toBe("2026-12-22T09:00:00.000Z");
    expect(zonedToUtc("2026-07-01", "10:00", "Europe/Paris").toISOString()).toBe("2026-07-01T08:00:00.000Z");
    expect(zonedToUtc("2026-03-29", "10:00", "Europe/Paris").toISOString()).toBe("2026-03-29T08:00:00.000Z");
    expect(zonedToUtc("2026-12-22", "10:00", "America/New_York").toISOString()).toBe("2026-12-22T15:00:00.000Z");
  });
  it("knows the local date and weekday", () => {
    expect(zonedDate(new Date("2026-12-20T23:30:00Z"), "Europe/Paris")).toEqual({ ymd: "2026-12-21", weekday: 1 });
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
  it("formats a time for the client", () => {
    expect(formatWhen(new Date("2026-12-22T14:00:00Z"), "Europe/Paris")).toBe("Tuesday, December 22, 2026 at 15:00 (Europe/Paris)");
  });
  it("generates slots within opening hours, lead time and horizon", () => {
    const slots = slotStarts(DEFAULT_AVAILABILITY, "2026-12-20", 3, now);
    // Sunday closed; Monday 21 is within the 24-hour lead time only after 12:00 UTC (13:00 Paris).
    expect(slots[0]!.toISOString()).toBe("2026-12-21T12:00:00.000Z");
    expect(slots.every((s) => s.getTime() >= now.getTime() + 24 * 3_600_000)).toBe(true);
    // Tuesday: 10:00–18:00 Paris in 30-minute slots = 16.
    expect(slots.filter((s) => s.toISOString().startsWith("2026-12-22")).length).toBe(16);
    expect(slots.at(-1)!.toISOString()).toBe("2026-12-22T16:30:00.000Z");
  });
});

describe("tickets", () => {
  it("reads references from subjects", () => {
    expect(parseRef("Re: [T-1042] Your order")).toBe(1042);
    expect(parseRef("Question about sizing")).toBeNull();
  });
  it("renders saved replies", () => {
    expect(renderMacro("Dear {{first_name}}, about {{order_number}} ({{ticket}})", { firstName: "Ada", orderNumber: "LE-2612-0001", ref: "T-1001" })).toBe("Dear Ada, about LE-2612-0001 (T-1001)");
    expect(renderMacro("Dear {{first_name}},", { ref: "T-1" })).toBe("Dear,");
  });
  it("sets priority and response time", () => {
    expect(startingPriority({ orderUsd: 4800 })).toBe(2);
    expect(startingPriority({ rfmSegment: "champion" })).toBe(2);
    expect(startingPriority({ tags: ["vip"] })).toBe(2);
    expect(startingPriority({ orderUsd: 900 })).toBe(3);
    expect(startingPriority({ orderUsd: 9000, requested: 4 })).toBe(4);
    expect(slaDue(1, now).toISOString()).toBe("2026-12-20T13:00:00.000Z");
    expect(slaDue(3, now).toISOString()).toBe("2026-12-21T12:00:00.000Z");
  });
  it("drops quoted history from email replies", () => {
    expect(stripQuoted("Thank you, that works.\n\nOn Mon, 21 Dec 2026 at 10:00, Luxe Echo wrote:\n> Dear Ada")).toBe("Thank you, that works.");
    expect(stripQuoted("Line\n> quoted")).toBe("Line");
  });
  it("signs the client's link", () => {
    expect(verifyTicketKey("t1", ticketKey("t1"))).toBe(true);
    expect(verifyTicketKey("t2", ticketKey("t1"))).toBe(false);
    expect(verifyTicketKey("t1", null)).toBe(false);
  });
});

describe("WhatsApp webhook", () => {
  it("verifies the signature over the raw body", () => {
    process.env.WHATSAPP_APP_SECRET = "s3cret";
    const raw = '{"entry":[]}';
    const sig = `sha256=${createHmac("sha256", "s3cret").update(raw).digest("hex")}`;
    expect(verifyWhatsAppSignature(raw, sig)).toBe(true);
    expect(verifyWhatsAppSignature(raw + " ", sig)).toBe(false);
    expect(verifyWhatsAppSignature(raw, null)).toBe(false);
    delete process.env.WHATSAPP_APP_SECRET;
    expect(verifyWhatsAppSignature(raw, sig)).toBe(false);
  });
  it("extracts text messages with the sender's name", () => {
    const body = { entry: [{ changes: [{ value: { contacts: [{ wa_id: "33612345678", profile: { name: "Ada" } }], messages: [{ from: "33612345678", type: "text", text: { body: "Hello" } }, { from: "33612345678", type: "image" }] } }] }] };
    expect(parseWhatsAppWebhook(body)).toEqual([{ phone: "+33612345678", name: "Ada", text: "Hello" }, { phone: "+33612345678", name: "Ada", text: "[image message: open WhatsApp to view]" }]);
  });
});

describe("links", () => {
  it("unsubscribe tokens round-trip and resist tampering", () => {
    const t = unsubscribeToken("Ada@Example.com");
    expect(readUnsubscribeToken(t)).toBe("ada@example.com");
    expect(readUnsubscribeToken(t.replace(/^./, "x"))).toBeNull();
    expect(readUnsubscribeToken("nonsense")).toBeNull();
  });
  it("records first-touch source from utm_source or an external referrer", () => {
    const req = (url: string, referer?: string) => ({ nextUrl: new URL(url), headers: new Headers(referer ? { referer } : {}) });
    expect(sourceFromRequest(req("https://luxeecho.com/en?utm_source=Instagram"), "luxeecho.com")).toBe("instagram");
    expect(sourceFromRequest(req("https://luxeecho.com/en", "https://www.google.com/search?q=x"), "luxeecho.com")).toBe("google.com");
    expect(sourceFromRequest(req("https://luxeecho.com/en", "https://luxeecho.com/en/cart"), "luxeecho.com")).toBeNull();
  });
});
