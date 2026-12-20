"use client";

import { useId, useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/lib/i18n/navigation";
import { useShop } from "../shop-provider";
import { Price, usePriceFormat } from "../price";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function GiftOptions() {
  const t = useTranslations("bag");
  const { cart, updateCart } = useShop();
  const id = useId();
  const [message, setMessage] = useState(cart.giftMessage ?? "");
  return (
    <div className="space-y-4 border-t border-line py-6">
      <label className="flex cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          className="mt-1 size-4 accent-[var(--ink)]"
          checked={cart.giftWrap}
          onChange={(e) => void updateCart({ giftWrap: e.target.checked })}
        />
        <span>
          <span className="block text-[14px]">{t("giftWrap")}</span>
          <span className="block text-[12px] text-ink-60">{t("giftWrapHint")}</span>
        </span>
      </label>
      {cart.giftWrap && (
        <div>
          <label htmlFor={`${id}-msg`} className="label-caps block text-ink-60">{t("giftMessage")}</label>
          <textarea
            id={`${id}-msg`}
            maxLength={200}
            rows={3}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            onBlur={() => void updateCart({ giftMessage: message.trim() || null })}
            placeholder={t("giftMessagePlaceholder")}
            className="mt-2 w-full resize-none border border-line bg-transparent p-3 text-[14px] focus:border-ink focus:outline-none"
          />
          <p className="text-right text-[11px] text-ink-60">{message.length}/200</p>
        </div>
      )}
    </div>
  );
}

export function InviteCode() {
  const t = useTranslations("bag");
  const { cart, updateCart } = useShop();
  const id = useId();
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const code = String(new FormData(e.currentTarget).get("code") ?? "").trim();
    if (!code) return;
    const r = await updateCart({ discountCode: code });
    setError(r.ok ? null : t("inviteInvalid"));
  }

  if (cart.discountCode) {
    return (
      <div className="flex items-center justify-between border-t border-line py-5 text-[13px]">
        <span>{t("inviteApplied", { code: cart.discountCode })}</span>
        <button type="button" className="label-caps link-hair text-ink-60" onClick={() => void updateCart({ discountCode: null })}>
          {t("inviteRemove")}
        </button>
      </div>
    );
  }
  return (
    <details className="group border-t border-line py-5">
      <summary className="label-caps cursor-pointer list-none text-ink-60 marker:hidden">{t("inviteToggle")}</summary>
      <form onSubmit={onSubmit} className="mt-4 flex items-end gap-4" noValidate>
        <div className="flex-1">
          <label htmlFor={`${id}-code`} className="sr-only">{t("inviteLabel")}</label>
          <Input id={`${id}-code`} name="code" autoComplete="off" placeholder={t("inviteLabel")} aria-invalid={!!error} className="uppercase" />
        </div>
        <Button type="submit" variant="outline" size="sm">{t("inviteApply")}</Button>
      </form>
      {error && <p role="alert" className="mt-2 text-[12px] text-danger">{error}</p>}
    </details>
  );
}

export function Totals() {
  const t = useTranslations("bag");
  const { cart } = useShop();
  const { inclVat, countryName } = usePriceFormat();
  return (
    <>
    <dl className="space-y-3 border-t border-line pt-6 text-[14px]">
      <div className="flex justify-between">
        <dt>{t("subtotal")}</dt>
        <dd><Price amount={cart.subtotal} /></dd>
      </div>
      {cart.discountTotal !== "0.00" && (
        <div className="flex justify-between text-ink-60">
          <dt>{t("invite")}</dt>
          <dd><Price amount={cart.discountTotal} prefix="−" /></dd>
        </div>
      )}
      <div className="flex justify-between">
        <dt>{t("delivery")}</dt>
        <dd>{t("deliveryValue")}</dd>
      </div>
      <div className="flex justify-between border-t border-line pt-4 font-medium">
        <dt>{t("total")}</dt>
        <dd data-testid="bag-total"><Price amount={cart.total} /></dd>
      </div>
    </dl>
    <p className="pt-4 text-[12px] text-ink-60" data-testid="bag-tax-note">{inclVat ? t("taxNoteVat", { country: countryName ?? "" }) : t("taxNote")}</p>
    </>
  );
}

export function CheckoutButton() {
  const t = useTranslations("bag");
  const { closeCart } = useShop();
  return (
    <div className="pt-6">
      <Button asChild className="w-full" size="lg">
        <Link href="/checkout" onClick={closeCart} data-testid="checkout-link">{t("checkout")}</Link>
      </Button>
      <p className="mt-3 text-center text-[12px] text-ink-60">{t("secureNote")}</p>
    </div>
  );
}
