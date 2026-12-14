"use client";

import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/lib/i18n/navigation";
import { cn } from "@/lib/utils";

export function AccountNav({ current }: { current: "orders" | "addresses" | "settings" }) {
  const t = useTranslations("account");
  const locale = useLocale();
  const items = [
    ["orders", "/account"],
    ["addresses", "/account/addresses"],
    ["settings", "/account/settings"],
  ] as const;
  return (
    <nav className="mt-10 flex flex-wrap items-center gap-8 border-b border-line pb-4" aria-label={t("title")}>
      {items.map(([k, href]) => (
        <Link key={k} href={href} aria-current={current === k ? "page" : undefined} className={cn("label-caps", current === k ? "text-ink" : "text-ink-60 hover:text-ink")}>
          {t(k)}
        </Link>
      ))}
      <form method="post" action={`/api/v1/auth/logout?locale=${locale}`} className="ml-auto">
        <button type="submit" className="label-caps text-ink-60 hover:text-ink" data-testid="sign-out">{t("signOut")}</button>
      </form>
    </nav>
  );
}
