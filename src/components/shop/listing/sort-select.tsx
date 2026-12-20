"use client";

import { useId } from "react";
import { useLocale, useTranslations } from "next-intl";
import { usePathname } from "@/lib/i18n/navigation";
import type { ListingQuery } from "@/modules/catalog/listing";
import { SORTS, listingUrl, type Sort } from "@/modules/catalog/listing-url";

export function SortSelect({ query }: { query: ListingQuery }) {
  const t = useTranslations("listing");
  const locale = useLocale();
  const pathname = usePathname();
  const id = useId();
  return (
    <span className="inline-flex items-center gap-3">
      <label htmlFor={id} className="label-caps text-ink-60">{t("sortBy")}</label>
      <select
        id={id}
        value={query.sort}
        onChange={(e) => window.location.assign(listingUrl(locale, pathname, { ...query, sort: e.target.value as Sort, page: 1 }))}
        className="cursor-pointer border-0 bg-transparent text-[13px]"
        data-testid="sort-select"
      >
        {SORTS.map((s) => (
          <option key={s} value={s}>{t(`sort.${s}`)}</option>
        ))}
      </select>
    </span>
  );
}
