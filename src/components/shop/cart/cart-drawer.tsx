"use client";

import { useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import { Link, usePathname } from "@/lib/i18n/navigation";
import { useShop } from "../shop-provider";
import { CartLines } from "./cart-lines";
import { CheckoutButton, Totals } from "./cart-summary";
import { Button } from "@/components/ui/button";

/** Slide-over bag (DESIGN.md §6 /cart: drawer + page). Focus is trapped and restored. */
export function CartDrawer() {
  const t = useTranslations("bag");
  const { cart, cartOpen, closeCart } = useShop();
  const panel = useRef<HTMLDivElement>(null);
  const pathname = usePathname();

  useEffect(() => closeCart(), [pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!cartOpen) return;
    const previous = document.activeElement as HTMLElement | null;
    panel.current?.querySelector<HTMLElement>("[data-autofocus]")?.focus();
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeCart();
      if (e.key === "Tab" && panel.current) {
        const f = panel.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input, textarea, select, [tabindex]:not([tabindex="-1"])');
        const first = f[0], last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
        else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
      previous?.focus();
    };
  }, [cartOpen, closeCart]);

  if (!cartOpen) return null;
  return (
    <div className="fixed inset-0 z-50">
      <div className="absolute inset-0 bg-night/40 [animation:rise_var(--dur)_var(--ease)_both]" onClick={closeCart} aria-hidden />
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="bag-title"
        className="absolute inset-y-0 right-0 flex w-full max-w-[480px] flex-col bg-paper shadow-none rise"
        data-testid="bag-drawer"
      >
        <div className="flex h-[72px] items-center justify-between border-b border-line px-8 md:h-[88px]">
          <h2 id="bag-title" className="label-caps">
            {t("title")} <span className="text-ink-60">({cart.itemCount})</span>
          </h2>
          <button type="button" className="label-caps" onClick={closeCart} data-autofocus>
            {t("close")}
          </button>
        </div>
        {cart.items.length === 0 ? (
          <div className="flex flex-1 flex-col items-start justify-center px-8">
            <p className="display text-[36px]">{t("empty")}</p>
            <Button asChild className="mt-10">
              <Link href="/collections/new-arrivals">{t("emptyCta")}</Link>
            </Button>
          </div>
        ) : (
          <>
            <div className="flex-1 overflow-y-auto px-8">
              <p className="pt-6 text-[13px] text-ink-60">{t("photographed")}</p>
              <CartLines compact />
            </div>
            <div className="border-t border-line px-8 pb-8">
              <Totals />
              <CheckoutButton />
              <Link href="/cart" className="label-caps link-hair mt-5 block text-center">{t("viewBag")}</Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
