"use client";

import { useTranslations } from "next-intl";
import { Link } from "@/lib/i18n/navigation";
import { useShop } from "../shop-provider";
import { CartLines } from "./cart-lines";
import { CheckoutButton, GiftOptions, InviteCode, Totals } from "./cart-summary";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

export function BagPage() {
  const t = useTranslations("bag");
  const { cart, cartReady } = useShop();

  return (
    <div className="container-luxe pb-24 pt-16 md:pb-36 md:pt-24">
      <h1 className="display text-[56px] font-light md:text-[80px]">{t("title")}</h1>
      {!cartReady ? (
        <div className="mt-12 space-y-6" aria-busy="true">
          <Skeleton className="h-32 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      ) : cart.items.length === 0 ? (
        <div className="mt-12">
          <p className="text-ink-60">{t("empty")}</p>
          <Button asChild className="mt-10">
            <Link href="/collections/new-arrivals">{t("emptyCta")}</Link>
          </Button>
        </div>
      ) : (
        <div className="mt-12 grid gap-16 lg:grid-cols-12">
          <section className="lg:col-span-7" aria-label={t("items")}>
            <p className="border-b border-line pb-6 text-[13px] text-ink-60">{t("photographed")}</p>
            <CartLines />
          </section>
          <aside className="lg:col-span-4 lg:col-start-9" aria-label={t("summary")}>
            <div className="lg:sticky lg:top-[120px]">
              <h2 className="label-caps pb-6">{t("summary")}</h2>
              <GiftOptions />
              <InviteCode />
              <Totals />
              <CheckoutButton />
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
