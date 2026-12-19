import { execFileSync } from "node:child_process";
import { expect, test, type Page } from "@playwright/test";

const MAILPIT = process.env.MAILPIT_URL ?? "http://localhost:8025";
const DB_ENV = { ...process.env, DATABASE_URL: process.env.DATABASE_URL ?? "postgresql://luxe:luxe@localhost:5432/luxe_echo" };

/** Production builds stream Suspense segments and reveal them a moment later; wait until none are pending. */
const settled = (page: Page) => expect(page.locator('div[hidden][id^="S:"]')).toHaveCount(0);

async function open(page: Page, url: string) {
  await page.goto(url);
  await settled(page);
}

const uniqueEmail = (tag: string) => `e2e+${tag}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;

async function addToBag(page: Page, slug: string) {
  await open(page, `/en/products/${slug}`);
  await page.getByTestId("add-to-bag").click();
  await expect(page.getByTestId("bag-drawer")).toBeVisible({ timeout: 10_000 });
}

async function fillCheckout(page: Page, email: string | null, country = "US") {
  if (email) await page.locator("#email").fill(email);
  await page.locator("#shipping-country").selectOption(country);
  await page.locator("#shipping-firstName").fill("Ada");
  await page.locator("#shipping-lastName").fill("Lovelace");
  await page.locator("#shipping-line1").fill("12 Marylebone Lane");
  await page.locator("#shipping-city").fill(country === "US" ? "New York" : "Berlin");
  await page.locator("#shipping-postalCode").fill(country === "US" ? "10001" : "10115");
  await page.locator("#shipping-phone").fill("+1 212 555 0100");
  await page.getByRole("checkbox", { name: /terms of sale/ }).check();
}

async function latestMail(to: string, subject: RegExp) {
  for (let i = 0; i < 40; i++) {
    const res = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`);
    const list = (await res.json()) as { messages: { ID: string; Subject: string }[] };
    const hit = list.messages?.find((m) => subject.test(m.Subject));
    if (hit) return (await (await fetch(`${MAILPIT}/api/v1/message/${hit.ID}`)).json()) as { Subject: string; Text: string; HTML: string };
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`no "${subject}" email for ${to}`);
}

test.describe("checkout", () => {
  test("guest pays, receives confirmation, then the order is shipped and tracked", async ({ page }) => {
    const email = uniqueEmail("guest");
    await addToBag(page, "coda-clutch");
    await page.getByTestId("checkout-link").click();
    await expect(page).toHaveURL(/\/en\/checkout$/);
    await fillCheckout(page, email);
    await expect(page.getByTestId("checkout-total")).toHaveText("$1,450");
    await expect(page.getByTestId("checkout-tax")).toHaveText("$0");
    // Only the local test provider has credentials here, so it is the one option, preselected.
    await expect(page.getByTestId("payment-options").getByRole("radio")).toHaveCount(1);
    await expect(page.getByTestId("payment-option-test").getByRole("radio")).toBeChecked();

    await page.getByTestId("place-order").click();
    await expect(page).toHaveURL(/checkout\/test-pay/);
    await page.getByTestId("test-pay-approve").click();

    const confirmation = page.getByTestId("order-confirmation");
    await expect(confirmation.first()).toHaveAttribute("data-status", "qc_pending", { timeout: 15_000 });
    await settled(page);
    await expect(page.getByRole("heading", { name: "Thank you." })).toBeVisible();
    await expect(page.getByTestId("order-total")).toHaveText("$1,450");
    await expect(page.getByTestId("bag-button")).toContainText("0");

    const number = (await page.getByTestId("order-number").textContent())!;
    const mail = await latestMail(email, /is confirmed/);
    expect(mail.Subject).toBe(`Your order ${number} is confirmed`);

    // Refreshing the confirmation never creates a second order.
    await page.reload();
    await settled(page);
    await expect(confirmation).toHaveAttribute("data-status", "qc_pending");

    // Atelier steps until the admin exists (M4): approve QC, pack, ship.
    for (const step of [["qc_sent"], ["packed"], ["shipped", "--carrier", "DHL Express", "--tracking", "JD014600006281234567"]]) {
      execFileSync("npx", ["tsx", "scripts/order-advance.ts", number, ...step], { env: DB_ENV, timeout: 30_000 });
    }
    const shipped = await latestMail(email, /on its way/);
    expect(shipped.Text).toContain("JD014600006281234567");

    // The magic link from the confirmation page opens an account that already holds the order.
    await page.reload();
    await settled(page);
    await page.getByRole("button", { name: "Email me a link" }).click();
    const link = (await latestMail(email, /sign-in link/)).Text.match(/https?:\/\/\S+/)![0];
    await page.goto(link);
    await expect(page).toHaveURL(/\/en\/account$/);
    await settled(page);
    await expect(page.getByTestId("account-orders")).toContainText(number);
    await open(page, (await page.getByRole("link", { name: "View order" }).getAttribute("href"))!);
    await expect(page.getByTestId("order-status")).toHaveText("Shipped");
    await expect(page.getByTestId("order-tracking")).toContainText("JD014600006281234567");
  });

  test("EU delivery adds VAT and charges in the chosen currency", async ({ page }) => {
    await addToBag(page, "coda-clutch");
    await open(page, "/en/checkout");
    await page.getByLabel("Currency").selectOption("EUR");
    await fillCheckout(page, uniqueEmail("eu"), "DE");
    // $1,450 × 0.92 = €1,334 → €1,335; VAT 19% = €253.65
    await expect(page.getByTestId("checkout-tax")).toHaveText("€253.65");
    await expect(page.getByTestId("checkout-total")).toHaveText("€1,588.65");
  });

  test("a declined payment never charges and can be retried", async ({ page }) => {
    await addToBag(page, "tacet-pouch");
    await open(page, "/en/checkout");
    await fillCheckout(page, uniqueEmail("decline"));
    await page.getByTestId("place-order").click();
    await page.getByTestId("test-pay-decline").click();
    await settled(page);
    await expect(page.getByRole("heading", { name: "Your payment didn't go through." })).toBeVisible();
    await expect(page.getByTestId("bag-button")).not.toContainText("(0)");

    await expect(page.getByTestId("payment-option-test").getByRole("radio")).toBeChecked();
    await page.getByTestId("retry-payment").click();
    await page.getByTestId("test-pay-approve").click();
    await expect(page.getByTestId("order-confirmation")).toHaveAttribute("data-status", "qc_pending", { timeout: 15_000 });
  });

  test("shows field errors and keeps what was typed", async ({ page }) => {
    await addToBag(page, "tacet-pouch");
    await open(page, "/en/checkout");
    await page.locator("#email").fill("not-an-email");
    await page.locator("#shipping-line1").fill("1 Example Street");
    await page.getByTestId("place-order").click();
    await expect(page.getByRole("alert").filter({ hasText: "please try again" })).toBeVisible();
    await expect(page.locator("#shipping-line1")).toHaveValue("1 Example Street");
    await expect(page.locator("#email")).toHaveAttribute("aria-invalid", "true");
  });

  test("orders API requires an idempotency key and replays the same order", async ({ request }) => {
    const product = await (await request.get("/api/v1/products/tacet-pouch")).json();
    const variant = product.data.variants.find((v: { stock: number }) => v.stock > 0);
    await request.post("/api/v1/cart/items", { data: { variantId: variant.id, quantity: 1 } });
    const body = {
      email: uniqueEmail("api"), currency: "USD", locale: "en", acceptsTerms: true,
      shipping: { firstName: "Ada", lastName: "L", line1: "1 St", city: "NYC", postalCode: "10001", country: "US", phone: "1" },
    };
    expect((await request.post("/api/v1/orders", { data: body })).status()).toBe(400);
    const key = `e2e-${Date.now()}-replay-key`;
    const a = await (await request.post("/api/v1/orders", { data: body, headers: { "Idempotency-Key": key } })).json();
    const b = await (await request.post("/api/v1/orders", { data: body, headers: { "Idempotency-Key": key } })).json();
    expect(a.data.orderNumber).toMatch(/^LE-\d{4}-\d{4}$/);
    expect(b.data.orderNumber).toBe(a.data.orderNumber);
  });

  test("payment options follow the configuration and an unavailable choice holds no stock", async ({ request }) => {
    const options = await (await request.post("/api/v1/checkout/payment-options", { data: { country: "US", currency: "USD" } })).json();
    expect(options.data).toEqual([{ provider: "test", methods: ["test"] }]);

    const product = await (await request.get("/api/v1/products/motet-mini-bag")).json();
    const variant = product.data.variants.find((v: { stock: number }) => v.stock > 0);
    await request.post("/api/v1/cart/items", { data: { variantId: variant.id, quantity: 1 } });
    const body = {
      email: uniqueEmail("method"), currency: "USD", locale: "en", acceptsTerms: true, paymentProvider: "infini",
      shipping: { firstName: "Ada", lastName: "L", line1: "1 St", city: "NYC", postalCode: "10001", country: "US", phone: "1" },
    };
    const res = await request.post("/api/v1/orders", { data: body, headers: { "Idempotency-Key": `e2e-${Date.now()}-method` } });
    expect(res.status()).toBe(422);
    expect((await res.json()).error.code).toBe("method_unavailable");
    const after = await (await request.get("/api/v1/products/motet-mini-bag")).json();
    expect(after.data.variants.find((v: { id: string }) => v.id === variant.id).stock).toBe(variant.stock);
  });

  test("webhooks reject unsigned events", async ({ request }) => {
    const res = await request.post("/api/v1/webhooks/test", { data: { id: "evt_forged", outcome: "paid" } });
    expect(res.status()).toBe(400);
  });
});

test.describe("account", () => {
  test("registers, signs out and signs back in with a password", async ({ page }) => {
    const email = uniqueEmail("reg");
    await open(page, "/en/account/login");
    await expect(async () => {
      await page.getByRole("tab", { name: "Create an account" }).click();
      await expect(page.getByLabel("First name")).toBeVisible({ timeout: 1000 });
    }).toPass();
    await page.getByLabel("First name").fill("Clara");
    await page.getByLabel("Last name").fill("Schumann");
    await page.locator("#email").fill(email);
    await page.getByLabel("Password").fill("a-long-passphrase");
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page.getByRole("heading", { name: "Welcome, Clara." })).toBeVisible();

    await page.getByTestId("sign-out").click();
    await expect(page).toHaveURL(/\/en$/);
    await open(page, "/en/account");
    await expect(page).toHaveURL(/account\/login/);
    await expect(async () => {
      await page.getByRole("tab", { name: "Use a password" }).click();
      await expect(page.getByLabel("Password")).toBeVisible({ timeout: 1000 });
    }).toPass();
    await page.locator("#email").fill(email);
    await page.getByLabel("Password").fill("wrong-password");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByText("That email and password don't match.")).toBeVisible();
    await page.getByLabel("Password").fill("a-long-passphrase");
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("heading", { name: "Welcome, Clara." })).toBeVisible();
  });
});
