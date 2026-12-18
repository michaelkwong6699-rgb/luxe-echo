import { expect, test, type Page } from "@playwright/test";

/** Production builds stream Suspense segments and reveal them a moment later; wait until none are pending. */
async function open(page: Page, url?: string) {
  await (url ? page.goto(url) : page.reload());
  await expect(page.locator('div[hidden][id^="S:"]')).toHaveCount(0);
}

/** After a full page load: streamed segments revealed and the listing controls hydrated. */
async function settledListing(page: Page) {
  await expect(page.locator('div[hidden][id^="S:"]')).toHaveCount(0);
  await page.waitForFunction(() => {
    const el = document.querySelector('[data-testid="sort-select"]');
    return !!el && Object.keys(el).some((k) => k.startsWith("__reactProps"));
  });
}

async function chooseFirstAvailableSize(page: Page) {
  const sizes = page.getByRole("group", { name: "Size" }).locator("button[aria-pressed]");
  const count = await sizes.count();
  for (let i = 0; i < count; i++) {
    const label = (await sizes.nth(i).getAttribute("aria-label")) ?? "";
    if (!label.includes("Sold out")) {
      await sizes.nth(i).click();
      return label;
    }
  }
  throw new Error("no size in stock");
}

test.describe("collections", () => {
  test("lists a category and filters by colour through the URL", async ({ page }) => {
    await open(page, "/en/collections/bags");
    await settledListing(page);
    await expect(page.getByRole("heading", { level: 1, name: "Bags" })).toBeVisible();
    const grid = page.getByTestId("product-grid");
    const total = await grid.getByRole("listitem").count();
    expect(total).toBeGreaterThan(5);

    await page.getByTestId("filter-button").click();
    await page.getByRole("checkbox", { name: /^Ink/ }).check();
    await page.getByTestId("filter-apply").click();
    await expect(page).toHaveURL(/color=Ink/);
    await settledListing(page);
    await expect(page.getByTestId("filter-button")).toHaveText(/\(1\)/);
    const filtered = await grid.getByRole("listitem").count();
    expect(filtered).toBeGreaterThan(0);
    expect(filtered).toBeLessThan(total);
  });

  // Regression: in production builds a client-side transition to the same listing with new
  // search params could stay suspended, so the click did nothing. Repeat to catch intermittent hangs.
  test("filter, filter chip and sort changes always apply", async ({ page }) => {
    await open(page, "/en/collections/bags");
    await settledListing(page);
    for (let round = 0; round < 4; round++) {
      await page.getByTestId("filter-button").click();
      await page.getByRole("checkbox", { name: /^Ink/ }).check();
      await page.getByTestId("filter-apply").click();
      await expect(page).toHaveURL(/color=Ink/, { timeout: 10_000 });
      await settledListing(page);
      await expect(page.getByTestId("filter-button")).toHaveText(/\(1\)/);

      await page.getByRole("link", { name: "Remove filter: Ink" }).click();
      await expect(page).not.toHaveURL(/color=/, { timeout: 10_000 });
      await settledListing(page);
      await expect(page.getByTestId("filter-button")).toHaveText(/^Filter$/);

      const sort = round % 2 ? "price-desc" : "price-asc";
      await page.getByTestId("sort-select").selectOption(sort);
      await expect(page).toHaveURL(new RegExp(`sort=${sort}`), { timeout: 10_000 });
      await settledListing(page);
      await expect(page.getByTestId("sort-select")).toHaveValue(sort);
    }
  });

  test("sorts by price, low to high", async ({ page }) => {
    await open(page, "/en/collections/all?sort=price-asc");
    const prices = await page.getByTestId("product-grid").getByRole("listitem").evaluateAll((els) =>
      els.map((el) => Number((el.textContent ?? "").match(/\$(\d{1,3}(?:,\d{3})*)/)?.[1]?.replace(/,/g, "") ?? NaN)),
    );
    expect(prices.length).toBeGreaterThan(5);
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
  });

  test("unknown collections show the not-found page", async ({ page }) => {
    await page.goto("/en/collections/does-not-exist");
    await expect(page.getByText("This page has moved on")).toBeVisible();
  });
});

test.describe("product and bag", () => {
  test("adds a bag to the bag from the product page", async ({ page }) => {
    await open(page, "/en/products/cadence-tote");
    await expect(page.getByRole("heading", { level: 1, name: "Cadence Tote" })).toBeVisible();
    await expect(page.getByTestId("product-price")).toHaveText("$3,200");
    await expect(page.locator('script[type="application/ld+json"]').first()).toBeAttached();

    await page.getByTestId("add-to-bag").click();
    const drawer = page.getByTestId("bag-drawer");
    await expect(drawer).toBeVisible();
    await expect(drawer.getByTestId("bag-line")).toHaveCount(1);
    await expect(drawer.getByTestId("bag-line")).toContainText("Cadence Tote");
    await expect(drawer.getByTestId("bag-total")).toHaveText("$3,200");

    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();
    await expect(page.getByTestId("bag-button")).toContainText("1");
  });

  test("requires a size for footwear, then manages the bag page", async ({ page }) => {
    await open(page, "/en/products/stave-penny-loafer");
    const add = page.getByTestId("add-to-bag");
    await expect(add).toBeDisabled();
    await expect(add).toHaveText("Select a size");
    const size = await chooseFirstAvailableSize(page);
    await expect(add).toBeEnabled();
    await add.click();
    await expect(page.getByTestId("bag-drawer").getByTestId("bag-line")).toContainText(`Size ${size}`);

    await open(page, "/en/cart");
    const line = page.getByTestId("bag-line");
    await expect(line).toHaveCount(1);
    const unit = Number((await page.getByTestId("bag-total").innerText()).replace(/[^\d]/g, ""));

    await line.getByRole("button", { name: "Increase quantity" }).click();
    await expect(line.getByRole("group", { name: "Quantity" })).toContainText("2");
    await expect(page.getByTestId("bag-total")).toHaveText(`$${(unit * 2).toLocaleString("en-US")}`);

    await page.getByText("Have an invitation code?").click();
    await page.getByPlaceholder("Invitation code").fill("NOT-A-CODE");
    await page.getByRole("button", { name: "Apply" }).click();
    await expect(page.getByText("This code isn't valid.")).toBeVisible();
    await page.getByPlaceholder("Invitation code").fill("atelier-preview");
    await page.getByRole("button", { name: "Apply" }).click();
    await expect(page.getByText("Invitation ATELIER-PREVIEW applied")).toBeVisible();
    await expect(page.getByTestId("bag-total")).toHaveText(`$${(unit * 2 * 0.9).toLocaleString("en-US")}`);

    await line.getByRole("button", { name: "Remove" }).click();
    await expect(page.getByText("Your bag is empty.")).toBeVisible();
  });

  test("checkout stays closed until payments ship", async ({ page }) => {
    await open(page, "/en/products/coda-clutch");
    await page.getByTestId("add-to-bag").click();
    const drawer = page.getByTestId("bag-drawer");
    await expect(drawer.getByRole("button", { name: "Proceed to Checkout" })).toBeDisabled();
    await expect(drawer).toContainText("Secure checkout opens in the next release.");
  });

  test("switching currency re-prices the page", async ({ page }) => {
    await open(page, "/en/products/cadence-tote");
    // Retry the selection: a change made before hydration is reset by React.
    await expect(async () => {
      await page.getByLabel("Currency").selectOption("EUR");
      await expect(page.getByTestId("product-price")).toContainText("€", { timeout: 1000 });
    }).toPass();
    await open(page);
    await expect(page.getByTestId("product-price")).toContainText("€");
  });

  test("cart API rejects quantities above the limit", async ({ request }) => {
    const product = await (await request.get("/api/v1/products/coda-clutch")).json();
    const variant = product.data.variants.find((v: { stock: number }) => v.stock > 0);
    const res = await request.post("/api/v1/cart/items", { data: { variantId: variant.id, quantity: 9 } });
    expect(res.status()).toBe(422);
  });
});

test.describe("search", () => {
  test("instant search returns matching pieces", async ({ page }) => {
    await open(page, "/en/search");
    await page.getByTestId("search-input").fill("loafer");
    const results = page.getByTestId("search-results");
    await expect(results.getByRole("listitem").first()).toBeVisible();
    await expect(results).toContainText(/Loafer/);
  });

  test("server-rendered search works from the URL", async ({ page }) => {
    await open(page, "/en/search?q=tote");
    await expect(page.getByTestId("search-results")).toContainText("Cadence Tote");
  });
});
