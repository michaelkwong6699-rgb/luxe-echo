import { deflateSync } from "node:zlib";
import { PrismaClient } from "@prisma/client";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { DEV_STAFF_PASSWORD, devTotpSecret } from "../src/db/seed/staff";
import { timeStep, totpAt } from "../src/modules/staff/totp";
import { parseCsv } from "../src/lib/csv";

/**
 * Admin (M4) end to end: sign-in with 2FA, role limits, products, the full order flow from QC photographs
 * to refund, clients, settings and staff, and the audit trail behind all of it. Desktop only, in order.
 */
const MAILPIT = process.env.MAILPIT_URL ?? "http://localhost:8025";
const db = new PrismaClient({ datasourceUrl: process.env.DATABASE_URL ?? "postgresql://luxe:luxe@localhost:5432/luxe_echo" });
const startedAt = new Date();

test.describe.configure({ mode: "serial" });
test.skip(({ isMobile }) => isMobile, "The admin is a desktop tool.");
test.setTimeout(120_000);
test.afterAll(async () => {
  for (const c of contexts.values()) await c.close();
  await db.$disconnect();
});

const settled = (page: Page) => expect(page.locator('div[hidden][id^="S:"]')).toHaveCount(0);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A fresh authenticator code. A code works once, so a second sign-in with the same secret waits for the next 30 s step. */
const usedSteps = new Map<string, number>();
async function code(secret: string) {
  for (;;) {
    const step = timeStep();
    if (step > (usedSteps.get(secret) ?? -1)) {
      usedSteps.set(secret, step);
      return totpAt(secret, step);
    }
    await sleep(31_000 - (Date.now() % 30_000));
  }
}

async function signIn(page: Page, email: string, password: string, secret?: string) {
  await page.goto("/admin/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Continue" }).click();
  const enroll = page.getByTestId("admin-enroll");
  await expect(enroll.or(page.getByTestId("admin-verify"))).toBeVisible();
  const key = (await enroll.isVisible()) ? (await page.getByTestId("totp-secret").textContent())! : secret!;
  await page.getByLabel("Authentication code").fill(await code(key));
  await page.getByRole("button", { name: /sign in/i }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByTestId("admin-staff")).toBeVisible();
  return key;
}

/** One signed-in browser context per dev role, shared by the tests below. */
const contexts = new Map<string, BrowserContext>();
async function as(browser: Browser, role: string): Promise<Page> {
  let ctx = contexts.get(role);
  if (!ctx) {
    ctx = await browser.newContext({ baseURL: test.info().project.use.baseURL });
    const page = await ctx.newPage();
    await signIn(page, `${role}@luxeecho.test`, DEV_STAFF_PASSWORD, devTotpSecret(role));
    contexts.set(role, ctx);
    return page;
  }
  return ctx.newPage();
}

async function open(page: Page, url: string) {
  const res = await page.goto(url);
  await settled(page);
  return res;
}

function png(w = 32, h = 40) {
  const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 255]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type: string, data: Buffer) => { const t = Buffer.concat([Buffer.from(type), data]); const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const c = Buffer.alloc(4); c.writeUInt32BE(crc(t)); return Buffer.concat([len, t, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.concat(Array.from({ length: h }, () => Buffer.concat([Buffer.from([0]), Buffer.alloc(w * 3, 0xb4)])));
  return { name: "photo.png", mimeType: "image/png", buffer: Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]) };
}

async function latestMail(to: string, subject: RegExp) {
  for (let i = 0; i < 40; i++) {
    const list = (await (await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`)).json()) as { messages: { ID: string; Subject: string }[] };
    const hit = list.messages?.find((m) => subject.test(m.Subject));
    if (hit) return (await (await fetch(`${MAILPIT}/api/v1/message/${hit.ID}`)).json()) as { Subject: string; Text: string };
    await sleep(500);
  }
  throw new Error(`no "${subject}" email for ${to}`);
}

const uniqueEmail = (tag: string) => `e2e+${tag}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;

/** A guest order paid with the local test provider; returns its number. */
async function placeOrder(page: Page, slugs: string[], email: string, outcome: "approve" | "decline" = "approve") {
  for (const slug of slugs) {
    await open(page, `/en/products/${slug}`);
    await page.getByTestId("add-to-bag").click();
    await expect(page.getByTestId("bag-drawer")).toBeVisible({ timeout: 10_000 });
  }
  await open(page, "/en/checkout");
  await page.locator("#email").fill(email);
  await page.locator("#shipping-country").selectOption("US");
  await page.locator("#shipping-firstName").fill("Ada");
  await page.locator("#shipping-lastName").fill("Lovelace");
  await page.locator("#shipping-line1").fill("12 Marylebone Lane");
  await page.locator("#shipping-city").fill("New York");
  await page.locator("#shipping-postalCode").fill("10001");
  await page.locator("#shipping-phone").fill("+1 212 555 0100");
  await page.getByRole("checkbox", { name: /terms of sale/ }).check();
  await page.getByTestId("place-order").click();
  await page.getByTestId(`test-pay-${outcome}`).click();
  if (outcome === "approve") await expect(page.getByTestId("order-confirmation")).toHaveAttribute("data-status", "qc_pending", { timeout: 15_000 });
  else {
    // While the page swaps from "confirming" to "declined" both trees can briefly coexist.
    await expect(page.getByTestId("retry-payment").first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("retry-payment")).toHaveCount(1);
  }
  return (await page.getByTestId("order-number").textContent())!.trim();
}

async function openOrder(page: Page, number: string) {
  await open(page, `/admin/orders?filter=all&q=${number}`);
  await page.getByRole("link", { name: number }).click();
  await expect(page.getByRole("heading", { name: number })).toBeVisible();
  await settled(page);
}

test.describe("admin", () => {
  test("is closed to strangers and to roles without access", async ({ page, request, browser }) => {
    expect((await request.get("/api/v1/admin/products")).status()).toBe(401);
    expect((await request.post("/api/v1/admin/orders/00000000-0000-4000-8000-000000000000/actions", { data: { action: "send_qc" } })).status()).toBe(401);
    await page.goto("/admin/products");
    await expect(page).toHaveURL(/\/admin\/login$/);

    // A wrong code is refused.
    await page.getByLabel("Email").fill("ops@luxeecho.test");
    await page.getByLabel("Password").fill(DEV_STAFF_PASSWORD);
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByLabel("Authentication code").fill("000000");
    await page.getByRole("button", { name: /sign in/i }).click();
    await expect(page.getByRole("alert")).toBeVisible();
    await expect(page).toHaveURL(/\/admin\/login$/);

    const wh = await as(browser, "warehouse");
    for (const url of ["/admin/products", "/admin/customers", "/admin/settings", "/admin/settings/staff"]) {
      const res = await wh.goto(url);
      expect(res?.status(), url).toBe(403);
      await expect(wh.getByRole("heading", { name: "Not available for your role" })).toBeVisible();
    }
    expect((await wh.request.get("/api/v1/admin/products")).status()).toBe(403);
    expect((await wh.request.get("/api/v1/admin/customers/export")).status()).toBe(403);
    // Warehouse sees the QC queue but not sales figures.
    await open(wh, "/admin");
    await expect(wh.getByTestId("kpi-qc")).toBeVisible();
    await expect(wh.getByTestId("kpi-gmv")).toHaveCount(0);
    await expect(wh.getByRole("navigation").getByRole("link", { name: "Products" })).toHaveCount(0);

    const support = await as(browser, "support");
    expect((await support.request.post("/api/v1/admin/orders/00000000-0000-4000-8000-000000000000/actions", { data: { action: "notes", notes: "x" } })).status()).toBe(403);
    // Data export and erasure (GDPR/CCPA) are for managers and the owner only.
    const anyId = "00000000-0000-4000-8000-000000000000";
    expect((await support.request.get(`/api/v1/admin/customers/${anyId}/privacy`)).status()).toBe(403);
    expect((await support.request.post(`/api/v1/admin/customers/${anyId}/privacy`, { data: { confirm: "x@example.com" } })).status()).toBe(403);
  });

  test("a product goes from draft to the shop: variants, images, activation", async ({ browser, page: shop }) => {
    const ops = await as(browser, "ops");
    const title = `Nocturne Card Case ${Date.now().toString(36)}`;
    await open(ops, "/admin/products/new");
    await ops.getByLabel("Title", { exact: true }).fill(title);
    await ops.getByLabel("Description", { exact: true }).fill("A slim case in full-grain calfskin, edges painted by hand.");
    await expect(ops.getByTestId("qc-list").locator("li")).toHaveCount(27);
    await ops.getByTestId("product-save").click();
    await expect(ops).toHaveURL(/\/admin\/products\/[0-9a-f-]{36}$/);
    await settled(ops);
    const slug = await ops.getByLabel("URL slug").inputValue();

    // Activating without variants and images is refused.
    await ops.getByLabel("Status").selectOption("active");
    await ops.getByTestId("product-save").click();
    await expect(ops.getByTestId("product-message")).toContainText("at least one variant and one image");

    await ops.getByText("Generate size × colour matrix").click();
    await ops.getByTestId("matrix-colors").fill("Noir #111111\nCognac #8a4b2a");
    await ops.getByTestId("matrix-price").fill("690");
    await ops.getByLabel("Starting stock").fill("4");
    await ops.getByTestId("matrix-generate").click();
    await settled(ops);
    await expect(ops.getByTestId("variants-table").locator("tbody tr")).toHaveCount(2);

    await ops.getByTestId("media-upload").setInputFiles([png(), { ...png(40, 50), name: "detail.png" }]);
    await settled(ops);
    await expect(ops.getByTestId("media-item")).toHaveCount(2);
    await ops.getByTestId("media-later").first().click();
    await ops.getByTestId("media-save").click();
    await expect(ops.getByText("Images saved.")).toBeVisible();

    await ops.getByLabel("Status").selectOption("active");
    await ops.getByTestId("product-save").click();
    await expect(ops.getByTestId("product-message")).toHaveText("Saved.");

    await open(shop, `/en/products/${slug}`);
    await expect(shop.getByRole("heading", { name: title })).toBeVisible();
    await expect(shop.getByText("$690").first()).toBeVisible();
  });

  test("product and client CSV: export then import changes nothing", async ({ browser }) => {
    const ops = await as(browser, "ops");
    const products = await (await ops.request.get("/api/v1/admin/products/export")).text();
    expect(parseCsv(products).length).toBeGreaterThan(100);
    const check = await ops.request.post("/api/v1/admin/products/import", { multipart: { file: { name: "p.csv", mimeType: "text/csv", buffer: Buffer.from(products) }, dryRun: "true" } });
    const pr = (await check.json()).data;
    expect(pr.errors).toEqual([]);
    expect([pr.products.created, pr.products.updated, pr.variants.created, pr.variants.updated]).toEqual([0, 0, 0, 0]);
    // Importing it for real is also a no-op, and a re-export is byte-identical.
    await ops.request.post("/api/v1/admin/products/import", { multipart: { file: { name: "p.csv", mimeType: "text/csv", buffer: Buffer.from(products) }, dryRun: "false" } });
    expect(await (await ops.request.get("/api/v1/admin/products/export")).text()).toBe(products);

    const support = await as(browser, "support");
    const clients = await (await support.request.get("/api/v1/admin/customers/export")).text();
    const cr = (await (await support.request.post("/api/v1/admin/customers/import", { multipart: { file: { name: "c.csv", mimeType: "text/csv", buffer: Buffer.from(clients) }, dryRun: "false" } })).json()).data;
    expect(cr.errors).toEqual([]);
    expect([cr.created, cr.updated]).toEqual([0, 0]);
    expect(await (await support.request.get("/api/v1/admin/customers/export")).text()).toBe(clients);
  });

  test("an order from payment to delivery: QC photographs, client approval, split shipment, refund", async ({ browser, page: client }) => {
    const email = uniqueEmail("admin-flow");
    const number = await placeOrder(client, ["coda-clutch", "tacet-pouch"], email);

    // Warehouse photographs each piece and sends them for approval.
    const wh = await as(browser, "warehouse");
    await openOrder(wh, number);
    await expect(wh.getByTestId("qc-send")).toBeDisabled();
    for (const input of await wh.getByTestId("qc-upload").all()) {
      await input.setInputFiles(png());
      await settled(wh);
    }
    await expect(wh.getByTestId("qc-item").locator("img")).toHaveCount(2);
    await wh.getByTestId("qc-send").click();
    await expect(wh.getByTestId("status-pill").first()).toHaveText("qc sent");

    // Packing waits for the client.
    await wh.getByTestId("move-packed").click();
    await expect(wh.getByTestId("status-message")).toContainText("not approved");

    const mail = await latestMail(email, new RegExp(`Photographs of your piece, order ${number}`));
    // The client is still on the success page; the link differs only by its #qc anchor, so leave first.
    await client.goto("about:blank");
    await client.goto(mail.Text.match(/https?:\/\/\S+#qc/)![0]);
    await settled(client);
    await expect(client.getByTestId("qc-approval").locator("img")).toHaveCount(2);
    await client.getByTestId("qc-approve").click();
    await expect(client.getByTestId("qc-approved")).toBeVisible();

    await wh.reload();
    await settled(wh);
    await wh.getByTestId("move-packed").click();
    await expect(wh.getByTestId("status-pill").first()).toHaveText("packed");

    // Two shipments: the clutch first, then the pouch.
    await wh.getByTestId("ship-tracking").fill("JD0000000001");
    await wh.getByTestId("ship-split").check();
    await wh.getByTestId("ship-qty").nth(1).fill("0");
    await wh.getByTestId("ship-submit").click();
    await expect(wh.getByTestId("shipment-row")).toHaveCount(1);
    await expect(wh.getByTestId("status-pill").first()).toHaveText("packed");
    await wh.getByTestId("ship-tracking").fill("JD0000000002");
    await wh.getByTestId("ship-submit").click();
    await expect(wh.getByTestId("shipment-row")).toHaveCount(2);
    await expect(wh.getByTestId("status-pill").first()).toHaveText("shipped");
    await wh.getByTestId("move-delivered").click();
    await expect(wh.getByTestId("status-pill").first()).toHaveText("delivered");

    // Ops refunds part of the payment as a gesture; more than what is left is refused.
    const ops = await as(browser, "ops");
    await openOrder(ops, number);
    ops.on("dialog", (d) => d.accept());
    await ops.getByTestId("refund-amount").fill("99999");
    await ops.getByTestId("refund-reason").fill("Client care gesture");
    await ops.getByTestId("refund-submit").click();
    await expect(ops.getByTestId("refund-message")).toContainText("can still be refunded");
    await ops.getByTestId("refund-amount").fill("150");
    await ops.getByTestId("refund-submit").click();
    await expect(ops.getByTestId("payment-row")).toContainText("refunded $150");
    await expect(ops.getByTestId("status-pill").first()).toHaveText("delivered");

    const timeline = ops.getByTestId("order-timeline");
    for (const step of ["qc photos added", "qc sent", "qc approved", "packed", "shipment created", "shipped", "delivered", "refund"]) await expect(timeline).toContainText(step);

    const csv = parseCsv(await (await ops.request.get("/api/v1/admin/orders/export")).text());
    const row = csv.find((r) => r[0] === number)!;
    expect(row[csv[0]!.indexOf("refunded")]).toBe("150.00");
    expect(row[csv[0]!.indexOf("status")]).toBe("delivered");
  });

  test("a price change before payment: the client pays the new total", async ({ browser, page: client }) => {
    const email = uniqueEmail("admin-price");
    const number = await placeOrder(client, ["tacet-pouch"], email, "decline");
    const ops = await as(browser, "ops");
    await openOrder(ops, number);
    await ops.getByTestId("price-discount").fill("100.00");
    await ops.getByTestId("price-reason").fill("Agreed with the client by phone");
    await ops.getByTestId("price-submit").click();
    await expect(ops.getByTestId("price-message")).toHaveText("Price updated.");
    await expect(ops.getByTestId("order-grand-total")).toHaveText(/^\$1,100(\.00)?$/);

    await client.reload();
    await settled(client);
    await client.getByTestId("retry-payment").click();
    await client.getByTestId("test-pay-approve").click();
    await expect(client.getByTestId("order-confirmation")).toHaveAttribute("data-status", "qc_pending", { timeout: 15_000 });
    await expect(client.getByTestId("order-total")).toHaveText("$1,100");
  });

  test("clients: search, tag and note", async ({ browser }) => {
    const support = await as(browser, "support");
    const email = uniqueEmail("client-tags");
    await db.customer.create({ data: { email, firstName: "Clara", lastName: "Schumann" } });
    await open(support, `/admin/customers?q=${encodeURIComponent(email)}`);
    await support.getByRole("link", { name: "Clara Schumann" }).click();
    await settled(support);
    await support.getByTestId("customer-tag-input").fill("VIP");
    await support.getByTestId("customer-tag-input").press("Enter");
    await support.getByTestId("customer-notes").fill("Prefers a call before dispatch.");
    await support.getByTestId("customer-save").click();
    await expect(support.getByTestId("customer-message")).toHaveText("Saved.");
    await open(support, "/admin/customers?tag=vip");
    await expect(support.getByTestId("customer-row").filter({ hasText: email })).toHaveCount(1);
  });

  test("settings: payments switches and order, allowlist safety, staff accounts", async ({ browser }) => {
    const owner = await as(browser, "owner");
    owner.on("dialog", (d) => d.accept());
    await open(owner, "/admin/settings");
    await expect(owner.getByTestId("payments-source")).toHaveText("From environment");
    await owner.getByTestId("enabled-paypal").uncheck();
    await owner.getByTestId("region-new").fill("US");
    await owner.getByTestId("region-add").click();
    await owner.getByTestId("region-US").getByTestId("order-up").last().click();
    await owner.getByTestId("payments-save").click();
    await expect(owner.getByTestId("payments-source")).toHaveText("Saved here");
    const saved = (await (await owner.request.get("/api/v1/admin/settings/payments")).json()).data;
    expect(saved.settings.enabled.paypal).toBe(false);
    expect(saved.settings.order.US).toEqual(["stripe", "infini", "paypal"]);
    await owner.getByRole("button", { name: "Use environment defaults" }).click();
    await expect(owner.getByTestId("payments-source")).toHaveText("From environment");

    // An allowlist that would lock the owner out is refused.
    await owner.getByTestId("ip-allowlist").fill("203.0.113.10");
    await owner.getByTestId("security-save").click();
    await expect(owner.getByTestId("security-message")).toContainText("locked out");

    // A new staff member gets a temporary password and must set up 2FA at first sign-in.
    const email = uniqueEmail("staff");
    await open(owner, "/admin/settings/staff");
    await owner.getByTestId("staff-name").fill("Nadia Fermata");
    await owner.getByTestId("staff-email").fill(email);
    await owner.getByTestId("staff-role").selectOption("content");
    await owner.getByTestId("staff-create").click();
    const password = (await owner.getByTestId("temp-password").textContent())!.trim();
    const ctx = await browser.newContext({ baseURL: test.info().project.use.baseURL });
    const newcomer = await ctx.newPage();
    await signIn(newcomer, email, password);
    await expect(newcomer.getByTestId("admin-staff")).toHaveText("Nadia Fermata");
    expect((await newcomer.goto("/admin/orders"))?.status()).toBe(403);

    // Deactivating signs them out at once.
    await owner.reload();
    await settled(owner);
    await owner.getByTestId("staff-row").filter({ hasText: email }).getByTestId("staff-toggle").click();
    await expect(owner.getByTestId("staff-message")).toContainText("signed out everywhere");
    expect((await newcomer.request.get("/api/v1/admin/settings/staff")).status()).toBe(401);
    await ctx.close();
  });

  test("every admin write left an audit entry with its author", async () => {
    const rows = await db.auditLog.findMany({ where: { createdAt: { gte: startedAt } }, select: { action: true, actorId: true } });
    const byStaff = new Set(rows.filter((r) => r.actorId).map((r) => r.action));
    for (const action of [
      "staff.login", "product.created", "product.variants_generated", "product.media_added", "product.media_updated", "product.updated",
      "product.csv_exported", "product.csv_imported", "customer.csv_imported", "customer.updated",
      "order.qc_photos_added", "order.qc_sent", "order.packed", "order.shipment_created", "order.shipped", "order.delivered", "order.refund", "order.price_changed",
      "settings.payments_saved", "settings.payments_reset", "staff.created", "staff.updated",
    ]) expect(byStaff, action).toContain(action);
    // The client's approval is recorded too, without a staff author.
    expect(rows.some((r) => r.action === "order.qc_approved" && !r.actorId)).toBe(true);
    // Refused logins are audited.
    expect(rows.some((r) => r.action.startsWith("staff.login_failed") || r.action === "staff.mfa_failed")).toBe(true);
  });
});
