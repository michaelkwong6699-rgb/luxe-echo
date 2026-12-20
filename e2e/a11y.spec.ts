import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/**
 * Accessibility (DESIGN.md §10, §14): WCAG 2.1 AA checks on the main shop pages with axe, and a purchase
 * made with the keyboard alone, from the product page to the paid order.
 */

const settled = (page: Page) => expect(page.locator('div[hidden][id^="S:"]')).toHaveCount(0);

async function axe(page: Page, url: string) {
  await page.goto(url);
  await settled(page);
  // Let entrance animations finish: axe measures colours as painted, and a fading heading is not yet at full contrast.
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  const serious = violations
    .filter((v) => v.impact === "serious" || v.impact === "critical")
    .map((v) => `${v.id} (${v.impact}): ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
  expect(serious, url).toEqual([]);
}

/** Presses Tab until the focused element matches, as a keyboard user would. */
async function tabTo(page: Page, selector: string, max = 80) {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press("Tab");
    if (await page.evaluate((s) => document.activeElement?.matches(s) ?? false, selector)) return;
  }
  throw new Error(`could not reach ${selector} with Tab`);
}

test.describe("accessibility", () => {
  for (const url of ["/en", "/en/collections/all", "/en/products/coda-clutch", "/en/client-care", "/en/client-care/appointment", "/en/pages/terms", "/en/journal", "/en/account/login", "/en/search", "/de/products/cadence-tote"]) {
    test(`no serious WCAG issues on ${url}`, async ({ page }) => {
      await axe(page, url);
    });
  }

  test("no serious WCAG issues in the bag and at checkout", async ({ page }) => {
    await page.goto("/en/products/coda-clutch");
    await settled(page);
    await page.getByTestId("add-to-bag").click();
    await expect(page.getByTestId("bag-drawer")).toBeVisible();
    await axe(page, "/en/cart");
    await axe(page, "/en/checkout");
  });

  test("a client buys with the keyboard alone", async ({ page }) => {
    await page.goto("/en/products/coda-clutch");
    await settled(page);

    await tabTo(page, '[data-testid="add-to-bag"]');
    await page.keyboard.press("Enter");
    await expect(page.getByTestId("bag-drawer")).toBeVisible({ timeout: 10_000 });
    // Focus moves into the bag; the way to checkout is reachable from there.
    await tabTo(page, '[data-testid="checkout-link"]', 30);
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/en\/checkout$/);
    await settled(page);

    const type = async (selector: string, text: string) => {
      await tabTo(page, selector);
      await page.keyboard.type(text);
    };
    await type("#email", `e2e+keyboard-${Date.now()}@example.com`);
    await tabTo(page, "#shipping-country");
    // Type-ahead on a focused select, as with a real keyboard.
    await page.keyboard.type("United States");
    await expect(page.locator("#shipping-country")).toHaveValue("US");
    await type("#shipping-firstName", "Ada");
    await type("#shipping-lastName", "Lovelace");
    await type("#shipping-line1", "12 Marylebone Lane");
    await type("#shipping-city", "New York");
    await type("#shipping-postalCode", "10001");
    await type("#shipping-phone", "+1 212 555 0100");
    await tabTo(page, 'input[type="checkbox"][name="acceptsTerms"]');
    await page.keyboard.press("Space");
    await expect(page.getByRole("checkbox", { name: /terms of sale/ })).toBeChecked();
    await expect(page.getByTestId("payment-option-test").getByRole("radio")).toBeChecked();

    await tabTo(page, '[data-testid="place-order"]');
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/checkout\/test-pay/, { timeout: 15_000 });
    await tabTo(page, '[data-testid="test-pay-approve"]', 20);
    await page.keyboard.press("Enter");

    await expect(page.getByTestId("order-confirmation").first()).toHaveAttribute("data-status", "qc_pending", { timeout: 15_000 });
  });
});
