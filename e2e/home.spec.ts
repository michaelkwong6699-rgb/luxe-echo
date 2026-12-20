import { expect, test } from "@playwright/test";
import { findViolations } from "../scripts/brand-rules";

test.describe("homepage", () => {
  test("redirects / to the default locale and renders the hero", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/en$/);
    await expect(page.getByRole("heading", { level: 1, name: "Crafted to resonate." })).toBeVisible();
    await expect(page.getByRole("link", { name: "Discover the Collection" })).toBeVisible();
  });

  test("shows eight new arrivals with prices and loaded images", async ({ page }) => {
    await page.goto("/en");
    const items = page.getByRole("list", { name: "New arrivals" }).getByRole("listitem");
    await expect(items).toHaveCount(8);
    await expect(items.first()).toContainText("$");
    const firstImg = items.first().locator("img").first();
    // Below the fold the images load lazily, once scrolled near.
    await firstImg.scrollIntoViewIfNeeded();
    await expect(firstImg).toBeVisible();
    await expect.poll(() => firstImg.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  });

  test("renders the atelier story and passes the brand originality rules", async ({ page }) => {
    await page.goto("/en");
    await expect(page.getByRole("heading", { name: "Slow by design." })).toBeVisible();
    const text = await page.locator("body").innerText();
    expect(findViolations(text)).toEqual([]);
    expect(text.toLowerCase()).not.toContain("affiliated");
  });

  test("falls back to English for untranslated locales", async ({ page }) => {
    await page.goto("/de");
    await expect(page.locator("html")).toHaveAttribute("lang", "de");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Crafted to resonate.");
    await expect(page.locator("body")).not.toContainText("TODO_TRANSLATE");
  });

  test("health endpoint reports dependencies", async ({ request }) => {
    const res = await request.get("/api/health");
    expect(res.ok()).toBe(true);
    expect((await res.json()).data.checks).toEqual({ database: "ok", redis: "ok" });
  });
});
