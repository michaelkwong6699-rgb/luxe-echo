import { revalidatePath } from "next/cache";
import { logger } from "./logger";

/**
 * Drops Next's page cache (ISR, 300 s) for the catalogue pages after an admin edit, so changes show at
 * once instead of within five minutes (DESIGN.md §10). Outside a Next request (worker, scripts) there
 * is no page cache to drop and the call is skipped.
 */
export function revalidateCatalogPages() {
  try {
    revalidatePath("/[locale]", "page");
    revalidatePath("/[locale]/products/[slug]", "page");
    revalidatePath("/[locale]/collections/[slug]", "page");
    revalidatePath("/sitemaps/[file]", "page");
  } catch (err) {
    logger.debug("revalidate.skipped", { err: String(err) });
  }
}
