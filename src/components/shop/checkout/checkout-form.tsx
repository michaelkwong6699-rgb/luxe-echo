"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/lib/i18n/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatMoney, fromMinor, toMinor } from "@/lib/currency";
import { isEU, taxMinor, taxRateBp } from "@/modules/checkout/regions";
import { useShop } from "../shop-provider";
import { AddressFields, Field, type Country, type FieldErrors } from "./address-fields";
import { PaymentOptions, usePaymentOptions, useSelectedProvider } from "./payment-options";
import type { QuoteDTO } from "@/modules/checkout/quote";

const KEY_STORAGE = "le_checkout_key";

function idempotencyKey() {
  let k = sessionStorage.getItem(KEY_STORAGE);
  if (!k) {
    k = crypto.randomUUID();
    sessionStorage.setItem(KEY_STORAGE, k);
  }
  return k;
}

function readAddress(fd: FormData, prefix: string) {
  const keys = ["firstName", "lastName", "company", "line1", "line2", "city", "region", "postalCode", "country", "phone"];
  return Object.fromEntries(keys.map((k) => [k, String(fd.get(`${prefix}.${k}`) ?? "").trim()]));
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="border-t border-line pt-10" aria-labelledby={`step-${n}`}>
      <h2 id={`step-${n}`} className="flex items-baseline gap-4">
        <span className="label-caps text-ink-60">{String(n).padStart(2, "0")}</span>
        <span className="display text-[32px]">{title}</span>
      </h2>
      <div className="mt-8">{children}</div>
    </section>
  );
}

export function CheckoutForm({
  countries,
  customer,
  defaultAddress,
}: {
  countries: Country[];
  customer: { email: string } | null;
  defaultAddress: Record<string, string> | null;
}) {
  const t = useTranslations("checkout");
  const locale = useLocale();
  const { cart, cartReady, currency, country: shopCountry } = useShop();
  const [country, setCountry] = useState(defaultAddress?.country ?? "");
  // Offer the delivery country chosen for price display, once it is known on the client.
  useEffect(() => {
    if (!country && shopCountry && countries.some((c) => c.code === shopCountry)) setCountry(shopCountry);
  }, [shopCountry, country, countries]);
  const [billingSame, setBillingSame] = useState(true);
  const [billingCountry, setBillingCountry] = useState("");
  const payCountry = billingSame ? country : billingCountry;
  const payment = usePaymentOptions(payCountry, currency);
  const [provider, setProvider] = useSelectedProvider(payment.options);
  const [quote, setQuote] = useState<QuoteDTO | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const errorRef = useRef<HTMLParagraphElement>(null);

  const refreshQuote = useCallback(async (c: string) => {
    if (!c) return setQuote(null);
    const res = await fetch("/api/v1/checkout/quote", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ country: c, currency }) });
    if (res.ok) setQuote((await res.json()).data);
  }, [currency]);

  // Re-price whenever destination, currency or the bag itself changes.
  useEffect(() => {
    if (cartReady && cart.items.length) void refreshQuote(country);
  }, [country, refreshQuote, cartReady, cart.items.length, cart.subtotal, cart.discountCode]);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const body = {
      email: String(fd.get("email") ?? customer?.email ?? ""),
      shipping: readAddress(fd, "shipping"),
      billingSameAsShipping: billingSame,
      billing: billingSame ? undefined : readAddress(fd, "billing"),
      currency,
      locale,
      acceptsMarketing: fd.get("acceptsMarketing") === "on",
      acceptsTerms: fd.get("acceptsTerms") === "on",
      paymentProvider: provider ?? undefined,
    };
    setBusy(true);
    setErrors({});
    setFormError(null);
    try {
      const res = await fetch("/api/v1/orders", { method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey() }, body: JSON.stringify(body) });
      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        window.location.assign(json.data.redirectUrl);
        return;
      }
      // No order was created (validation, empty bag…): start afresh next time. When the order exists but its
      // payment could not start, keep the key so trying again reuses the order that already holds the pieces.
      if (res.status < 500 && !["payment_rejected", "method_unavailable"].includes(json?.error?.code)) sessionStorage.removeItem(KEY_STORAGE);
      setErrors(json?.error?.fields ?? {});
      setFormError(json?.error?.fields ? t("error") : (json?.error?.message ?? t("error")));
    } catch {
      setFormError(t("error"));
    }
    setBusy(false);
    requestAnimationFrame(() => errorRef.current?.focus());
  }

  if (cartReady && cart.items.length === 0) {
    return (
      <div className="mt-12">
        <p className="text-ink-60">{t("empty")}</p>
        <Button asChild className="mt-10"><Link href="/collections/new-arrivals">{t("emptyCta")}</Link></Button>
      </div>
    );
  }

  const money = (v: string) => formatMoney(v, quote?.currency ?? currency, locale);
  // EU: show amounts including VAT; the total is the exact amount charged.
  const inclVat = !!quote && isEU(country);
  const gross = (v: string) => (inclVat ? fromMinor(toMinor(v) + taxMinor(toMinor(v), country)) : v);
  const vatRate = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 1 }).format(taxRateBp(country) / 10_000);

  return (
    <form onSubmit={onSubmit} noValidate className="mt-12 grid gap-16 lg:grid-cols-12" data-testid="checkout-form">
      <div className="space-y-14 lg:col-span-7">
        {formError && (
          <p ref={errorRef} tabIndex={-1} role="alert" className="border border-danger/40 px-5 py-4 text-[14px] text-danger">{formError}</p>
        )}

        <Step n={1} title={t("steps.information")}>
          {customer ? (
            <p className="text-[14px] text-ink-60">{t("signedInAs", { email: customer.email })}</p>
          ) : (
            <div className="grid gap-y-3">
              <Field id="email" label={t("email")} error={errors.email?.[0]}>
                <Input id="email" name="email" type="email" autoComplete="email" required aria-invalid={!!errors.email} />
              </Field>
              <p className="text-[13px] text-ink-60">
                {t("signInPrompt")} <Link href="/account/login?next=/checkout" className="link-hair text-ink">{t("signIn")}</Link>
              </p>
            </div>
          )}
          <h3 className="label-caps mb-6 mt-12">{t("shippingAddress")}</h3>
          <AddressFields prefix="shipping" countries={countries} defaults={defaultAddress ?? undefined} errors={errors} onCountryChange={setCountry} />
        </Step>

        <Step n={2} title={t("steps.delivery")}>
          <div className="flex items-center justify-between border border-ink px-5 py-4 text-[14px]">
            <span>{t("deliveryMethod")}</span>
            <span>{t("deliveryValue")}</span>
          </div>
          <p className="mt-4 text-[13px] leading-relaxed text-ink-60">{t("deliveryNote")}</p>
        </Step>

        <Step n={3} title={t("steps.payment")}>
          <label className="flex cursor-pointer items-center gap-3 text-[14px]">
            <input type="checkbox" checked={billingSame} onChange={(e) => setBillingSame(e.target.checked)} className="size-4 accent-[var(--ink)]" />
            {t("billingSame")}
          </label>
          {!billingSame && (
            <div className="mt-8">
              <h3 className="label-caps mb-6">{t("billingAddress")}</h3>
              <AddressFields prefix="billing" countries={countries} errors={errors} onCountryChange={setBillingCountry} />
            </div>
          )}
          <div className="mt-10">
            <PaymentOptions options={payment.options} loaded={payment.loaded} hasCountry={!!payCountry} value={provider} onChange={setProvider} />
          </div>
          <p className="mt-8 text-[13px] leading-relaxed text-ink-60">{t("paymentNote")} {t("statement")}</p>
          <div className="mt-8 space-y-4 text-[14px]">
            <label className="flex cursor-pointer items-start gap-3">
              <input type="checkbox" name="acceptsMarketing" className="mt-1 size-4 accent-[var(--ink)]" />
              {t("marketing")}
            </label>
            <label className="flex cursor-pointer items-start gap-3">
              <input type="checkbox" name="acceptsTerms" required className="mt-1 size-4 accent-[var(--ink)]" aria-invalid={!!errors.acceptsTerms} />
              <span>
                {t.rich("terms", {
                  terms: (c) => <Link href="/pages/terms" className="link-hair">{c}</Link>,
                  privacy: (c) => <Link href="/pages/privacy" className="link-hair">{c}</Link>,
                })}
              </span>
            </label>
            {errors.acceptsTerms && <p className="text-[12px] text-danger">{errors.acceptsTerms[0]}</p>}
          </div>
          <Button type="submit" size="lg" className="mt-10 w-full" disabled={busy || !cartReady || (payment.loaded && !payment.options.length)} data-testid="place-order">
            {busy ? t("placing") : t("placeOrder")}
          </Button>
        </Step>
      </div>

      <aside className="lg:col-span-4 lg:col-start-9" aria-label={t("summary")}>
        <div className="lg:sticky lg:top-[120px]">
          <div className="flex items-baseline justify-between pb-6">
            <h2 className="label-caps">{t("summary")}</h2>
            <Link href="/cart" className="label-caps link-hair text-ink-60">{t("edit")}</Link>
          </div>
          <ul className="divide-y divide-line border-y border-line">
            {cart.items.map((i) => (
              <li key={i.id} className="grid grid-cols-[64px_1fr_auto] gap-4 py-4 text-[13px]">
                {/* eslint-disable-next-line @next/next/no-img-element -- small placeholder thumbnail */}
                {i.image ? <img src={i.image.url} alt="" className="aspect-[4/5] w-16 bg-bone object-cover" /> : <span />}
                <div>
                  <p className="font-display text-[17px] leading-tight">{i.title}</p>
                  <p className="text-ink-60">{[i.color, i.size].filter(Boolean).join(" · ")}{i.quantity > 1 && ` × ${i.quantity}`}</p>
                </div>
                <span className="tabular">{quote ? money(gross(quote.lines.find((l) => l.variantId === i.variantId)?.lineTotal ?? "0")) : ""}</span>
              </li>
            ))}
          </ul>
          <div className="pt-6 text-[14px]" data-testid="checkout-summary">
            {quote ? (
              <dl className="space-y-3">
                {!inclVat && <div className="flex justify-between"><dt>{t("subtotal")}</dt><dd className="tabular">{money(quote.subtotal)}</dd></div>}
                {quote.discountTotal !== "0.00" && <div className="flex justify-between text-ink-60"><dt>{t("invite")}</dt><dd className="tabular">−{money(gross(quote.discountTotal))}</dd></div>}
                <div className="flex justify-between"><dt>{t("delivery")}</dt><dd>{t("deliveryValue")}</dd></div>
                {!inclVat && <div className="flex justify-between"><dt>{t("tax")}</dt><dd className="tabular" data-testid="checkout-tax">{money(quote.taxTotal)}</dd></div>}
                <div className="flex justify-between border-t border-line pt-4 font-medium"><dt>{t("total")}</dt><dd className="tabular" data-testid="checkout-total">{money(quote.total)}</dd></div>
                {inclVat && <div className="flex justify-between text-[13px] text-ink-60"><dt>{t("vatIncluded", { rate: vatRate })}</dt><dd className="tabular" data-testid="checkout-tax">{money(quote.taxTotal)}</dd></div>}
              </dl>
            ) : (
              <p className="text-[13px] text-ink-60">{t("chooseCountry")}</p>
            )}
          </div>
        </div>
      </aside>
    </form>
  );
}
