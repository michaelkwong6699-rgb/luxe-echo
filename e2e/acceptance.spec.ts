import { createHmac, randomUUID } from "node:crypto";
import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";
import { expect, request as pwRequest, test, type APIRequestContext } from "@playwright/test";

/**
 * DESIGN.md §14 acceptance items that are about the system as a whole rather than one screen:
 * no overselling under concurrency, webhook replays never book twice, the admin API is closed to strangers,
 * EU prices include VAT, the SEO files, and a client's own data export.
 */

const DATABASE_URL = process.env.DATABASE_URL ?? "postgresql://luxe:luxe@localhost:5432/luxe_echo";
const BASE = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const TEST_WEBHOOK_SECRET = "le_test_webhook_secret_not_for_production"; // src/modules/payments/test-provider.ts

const uniqueEmail = (tag: string) => `e2e+${tag}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
const shipping = { firstName: "Ada", lastName: "L", line1: "1 St", city: "NYC", postalCode: "10001", country: "US", phone: "1" };

function signed(body: string) {
  const t = Math.floor(Date.now() / 1000);
  return `t=${t},v1=${createHmac("sha256", TEST_WEBHOOK_SECRET).update(`${t}.${body}`).digest("hex")}`;
}

async function placeOrder(api: APIRequestContext, variantId: string, tag: string) {
  const add = await api.post("/api/v1/cart/items", { data: { variantId, quantity: 1 } });
  if (!add.ok()) return { status: add.status(), stage: "cart" as const };
  const res = await api.post("/api/v1/orders", {
    data: { email: uniqueEmail(tag), currency: "USD", locale: "en", acceptsTerms: true, shipping },
    headers: { "Idempotency-Key": `e2e-${tag}-${randomUUID()}` },
  });
  return { status: res.status(), stage: "order" as const, body: await res.json() };
}

test.describe("acceptance", () => {
  let db: PrismaClient;
  test.beforeAll(() => {
    db = new PrismaClient({ datasourceUrl: DATABASE_URL });
  });
  test.afterAll(async () => {
    await db.$disconnect();
  });

  test("100 simultaneous orders for 5 pieces sell exactly 5", async () => {
    test.setTimeout(120_000);
    // A private copy of a seeded piece with one variant holding 5, so no other test competes for it.
    const slug = `e2e-oversell-${Date.now()}`;
    const [{ id: productId }] = await db.$queryRawUnsafe<[{ id: string }]>(
      `insert into products select (jsonb_populate_record(null::products, to_jsonb(p) || jsonb_build_object('id', gen_random_uuid(), 'slug', $1::text))).* from products p where p.status = 'active' order by p.created_at limit 1 returning id`,
      slug,
    );
    const [{ id: variantId }] = await db.$queryRawUnsafe<[{ id: string }]>(
      `insert into variants select (jsonb_populate_record(null::variants, to_jsonb(v) || jsonb_build_object('id', gen_random_uuid(), 'product_id', $1::uuid, 'sku', $2::text, 'stock', 5))).* from variants v order by v.created_at limit 1 returning id`,
      productId,
      `${slug.toUpperCase()}-1`,
    );

    const clients = await Promise.all(Array.from({ length: 100 }, () => pwRequest.newContext({ baseURL: BASE })));
    try {
      // Every client fills a bag first (adding does not hold stock), then all place their orders at once.
      for (const c of clients) expect((await c.post("/api/v1/cart/items", { data: { variantId, quantity: 1 } })).ok()).toBe(true);
      const results = await Promise.all(
        clients.map(async (c, i) => {
          const res = await c.post("/api/v1/orders", {
            data: { email: uniqueEmail(`oversell${i}`), currency: "USD", locale: "en", acceptsTerms: true, shipping },
            headers: { "Idempotency-Key": `e2e-oversell-${randomUUID()}` },
          });
          return { status: res.status(), code: res.ok() ? null : ((await res.json()) as { error: { code: string } }).error.code };
        }),
      );
      const sold = results.filter((r) => r.status === 201).length;
      const refused = results.filter((r) => r.status === 409 && r.code === "out_of_stock").length;
      expect({ sold, refused }).toEqual({ sold: 5, refused: 95 });
      const variant = await db.variant.findUniqueOrThrow({ where: { id: variantId } });
      expect(variant.stock).toBe(0);
      expect(await db.orderItem.count({ where: { variantId } })).toBe(5);
    } finally {
      await Promise.all(clients.map((c) => c.dispose()));
      await db.product.update({ where: { id: productId }, data: { status: "archived" } });
    }
  });

  test("a replayed or duplicated payment webhook books the payment once", async ({ request }) => {
    const product = await (await request.get("/api/v1/products/tacet-pouch")).json();
    const variant = product.data.variants.find((v: { stock: number }) => v.stock > 0);
    const placed = await placeOrder(request, variant.id, "replay");
    expect(placed.status).toBe(201);
    const url = new URL(placed.body.data.redirectUrl);
    const event = {
      id: `test_evt_${randomUUID()}`,
      outcome: "paid",
      session: url.searchParams.get("session"),
      order: url.searchParams.get("order"),
      amount: url.searchParams.get("amount"),
      currency: url.searchParams.get("currency"),
    };
    const send = (e: typeof event) => {
      const body = JSON.stringify(e);
      return request.post("/api/v1/webhooks/test", { data: body, headers: { "content-type": "application/json", "le-test-signature": signed(body) } });
    };
    // The same event three times (PSP retries), then a second event for the same payment (a duplicate notification).
    for (let i = 0; i < 3; i++) expect((await send(event)).status()).toBeLessThan(300);
    expect((await send({ ...event, id: `test_evt_${randomUUID()}` })).status()).toBeLessThan(300);

    const order = await db.order.findUniqueOrThrow({ where: { number: placed.body.data.orderNumber }, include: { payments: true } });
    expect(order.status).toBe("qc_pending");
    const captured = order.payments.filter((p) => p.status === "captured");
    expect(captured).toHaveLength(1);
    expect(captured[0]!.amount.toString()).toBe(order.grandTotal.toString());
  });

  test("every admin API refuses a visitor who is not signed in", async ({ request }) => {
    const root = path.join(process.cwd(), "src/app/api/v1/admin");
    const routes: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = path.join(dir, name);
        if (statSync(p).isDirectory()) walk(p);
        else if (name === "route.ts") routes.push(path.relative(root, dir));
      }
    };
    walk(root);
    expect(routes.length).toBeGreaterThan(30);
    const anyId = "00000000-0000-4000-8000-000000000000";
    for (const r of routes) {
      const url = `/api/v1/admin/${r.replace(/\[[^\]]+\]/g, anyId)}`.replace(/\/$/, "");
      // The sign-in steps are the only admin endpoints a stranger may call.
      if (/^auth\//.test(r)) continue;
      for (const method of ["get", "post"] as const) {
        const status = (await request[method](url, method === "post" ? { data: {} } : undefined)).status();
        expect([401, 403, 405], `${method.toUpperCase()} ${url} → ${status}`).toContain(status);
      }
    }
  });

  test("EU visitors see prices with their country's VAT; others see the net price", async ({ browser }) => {
    const productPage = async (country: string) => {
      const ctx = await browser.newContext({ baseURL: BASE });
      await ctx.addCookies([
        { name: "LE_COUNTRY", value: country, url: BASE },
        { name: "LE_CURRENCY", value: "USD", url: BASE },
      ]);
      const page = await ctx.newPage();
      await page.goto("/en/products/coda-clutch");
      return { page, price: page.getByTestId("product-price").locator("[data-currency]").first(), note: page.getByTestId("product-tax-note"), close: () => ctx.close() };
    };
    const de = await productPage("DE");
    // The page is cached for everyone, so the visitor's country is applied in the browser once it has loaded.
    await expect(de.price).toHaveAttribute("data-incl-vat", "true");
    await expect(de.price).toHaveText("$1,725.50"); // $1,450 + 19% German VAT
    await expect(de.note).toContainText("VAT");
    await de.close();

    const us = await productPage("US");
    await expect(us.note).not.toContainText("VAT included");
    await expect(us.price).toHaveText("$1,450");
    await expect(us.price).not.toHaveAttribute("data-incl-vat", /.*/);
    await us.close();
  });

  test("search engines get canonical, hreflang, sitemaps and robots rules", async ({ request }) => {
    const robots = await (await request.get("/robots.txt")).text();
    for (const rule of ["Disallow: /admin", "Disallow: /api/", "Disallow: /*/checkout"]) expect(robots).toContain(rule);
    expect(robots).toMatch(/Sitemap: .*\/sitemap\.xml/);

    const index = await (await request.get("/sitemap.xml")).text();
    expect(index).toContain("/sitemaps/de.xml");
    const de = await request.get("/sitemaps/de.xml");
    expect(de.headers()["content-type"]).toContain("xml");
    const deXml = await de.text();
    expect(deXml).toContain("/de/products/coda-clutch");
    expect(deXml).toContain('hreflang="x-default"');

    const html = await (await request.get("/fr/products/coda-clutch")).text();
    expect(html).toMatch(/<link rel="canonical" href="[^"]*\/fr\/products\/coda-clutch"/);
    expect(html).toMatch(/hreflang="de" href="[^"]*\/de\/products\/coda-clutch"/i);
    expect(html).toContain('"@type":"BreadcrumbList"');

    for (const slug of ["terms", "privacy", "shipping-returns", "imprint"]) expect((await request.get(`/en/pages/${slug}`)).status()).toBe(200);
    expect((await request.get("/en/pages/not-a-page")).status()).toBe(404);
  });

  test("a client downloads everything held about them", async ({ request }) => {
    const email = uniqueEmail("export");
    const reg = await request.post("/api/v1/auth/register", { data: { email, password: "a-long-test-passphrase-42", firstName: "Grace", lastName: "Hopper" } });
    expect(reg.status()).toBe(201);
    const res = await request.get("/api/v1/account/export");
    expect(res.status()).toBe(200);
    expect(res.headers()["content-disposition"]).toContain("attachment");
    expect(res.headers()["cache-control"]).toContain("no-store");
    const data = await res.json();
    expect(data.profile.email).toBe(email);
    expect(Array.isArray(data.orders)).toBe(true);
    const customer = await db.customer.findUniqueOrThrow({ where: { email } });
    const audit = await db.auditLog.findFirst({ where: { action: "customer.exported", entityId: customer.id } });
    expect(audit).not.toBeNull();
  });
});
