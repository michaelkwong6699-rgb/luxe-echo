"use client";

import { useTranslations } from "next-intl";
import { useShop } from "../shop-provider";

export function BagButton() {
  const t = useTranslations("nav");
  const { cart, openCart } = useShop();
  return (
    <button type="button" onClick={openCart} className="label-caps link-hair" aria-haspopup="dialog" data-testid="bag-button">
      {t("bagCount", { count: cart.itemCount })}
    </button>
  );
}
