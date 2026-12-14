"use client";

import { useId } from "react";
import { useTranslations } from "next-intl";
import { useRouter, usePathname } from "@/lib/i18n/navigation";
import { SORTS, toSearchParams, type ListingQuery, type Sort } from "@/modules/catalog/listing";

export function SortSelect({ query }: { query: ListingQuery }) {
  const t = useTranslations("listing");
  const router = useRouter();
  const pathname = usePathname();
  const id = useId();
  return (
    <span className="inline-flex items-center gap-3">
      <label htmlFor={id} className="label-caps text-ink-60">{t("sortBy")}</label>
      <select
        id={id}
        value={query.sort}
        onChange={(e) => {
          const sp = toSearchParams({ ...query, sort: e.target.value as Sort, page: 1 });
          router.push(`${pathname}${sp.size ? `?${sp}` : ""}`, { scroll: false });
        }}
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
