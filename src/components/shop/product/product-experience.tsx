"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import type { ProductDetailDTO, VariantDTO } from "@/modules/catalog/types";
import { hasSizeGuide } from "@/modules/catalog/size-guide";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Link } from "@/lib/i18n/navigation";
import { MediaImage } from "../media-image";
import { Price, usePriceFormat } from "../price";
import { useShop } from "../shop-provider";
import { SizeGuide } from "./size-guide";
import { cn } from "@/lib/utils";
import { useBotCheck } from "@/components/shop/bot-check";

const MEASURE_KEYS = ["width", "height", "depth", "chest", "length", "shoulder", "insoleLength"] as const;

export function ProductExperience({ product }: { product: ProductDetailDTO }) {
  const t = useTranslations("product");
  const { addItem } = useShop();
  const { inclVat, countryName } = usePriceFormat();
  const bot = useBotCheck("restock");
  const firstAvailable = product.variants.find((v) => v.stock > 0) ?? product.variants[0]!;
  const [colour, setColour] = useState<string>(firstAvailable.color ?? product.colours[0]?.name ?? "");
  // The page is cached (ISR), so a colour named in the link (?colour=, e.g. from the bag) is applied after hydration.
  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get("colour");
    if (wanted && product.colours.some((c) => c.name === wanted)) setColour(wanted);
  }, [product.colours]);
  const [size, setSize] = useState<string | null>(product.sizes.length ? null : null);
  const [status, setStatus] = useState<{ kind: "idle" | "busy" | "error" | "notified"; message?: string }>({ kind: "idle" });

  const variant: VariantDTO | undefined = useMemo(
    () => product.variants.find((v) => v.color === colour && (product.sizes.length === 0 || v.size === size)),
    [product, colour, size],
  );
  const images = product.imagesByColour[colour] ?? Object.values(product.imagesByColour)[0] ?? [];
  const needsSize = product.sizes.length > 0 && !size;
  const soldOut = variant ? variant.stock <= 0 : false;

  function chooseColour(name: string) {
    setColour(name);
    setStatus({ kind: "idle" });
    const url = new URL(window.location.href);
    url.searchParams.set("colour", name);
    window.history.replaceState(null, "", url);
  }

  async function onAdd() {
    if (!variant || soldOut) return;
    setStatus({ kind: "busy" });
    const r = await addItem(variant.id, 1);
    setStatus(r.ok ? { kind: "idle" } : { kind: "error", message: r.message });
  }

  async function onNotify(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!variant) return;
    const email = new FormData(e.currentTarget).get("email");
    const res = await fetch("/api/v1/restock-alerts", { method: "POST", headers: { "Content-Type": "application/json", ...(await bot.headers()) }, body: JSON.stringify({ email, variantId: variant.id }) });
    bot.reset();
    setStatus(res.ok ? { kind: "notified" } : { kind: "error", message: t("notifyError") });
  }

  const price = variant?.price ?? firstAvailable.price;

  return (
    <div className="grid gap-10 lg:grid-cols-12 lg:gap-0">
      {/* Gallery: horizontal snap on mobile, vertical stack on desktop */}
      <div className="min-w-0 lg:col-span-7">
        <ul tabIndex={0} className="no-scrollbar -mx-[var(--gutter)] flex snap-x snap-mandatory gap-2 overflow-x-auto px-[var(--gutter)] scroll-px-[var(--gutter)] lg:mx-0 lg:grid lg:grid-cols-2 lg:gap-2 lg:overflow-visible lg:px-0" aria-label={t("gallery")}>
          {images.map((img, i) => (
            <li key={img.url} className={cn("w-[86vw] shrink-0 snap-start bg-bone sm:w-[60vw] lg:w-auto", i === 0 && "lg:col-span-2")}>
              <div className={img.role === "detail" ? "aspect-square" : "aspect-[4/5]"}>
                {img.mimeType === "video/mp4" ? (
                  <video src={img.url} aria-label={img.alt} controls muted playsInline loop preload="metadata" className="h-full w-full object-cover" />
                ) : (
                  <MediaImage src={img.url} alt={img.alt} width={img.width} height={img.height} priority={i === 0} sizes="(min-width: 1024px) 58vw, 86vw" />
                )}
              </div>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-[12px] text-ink-60">{t("photographed")}</p>
      </div>

      {/* Purchase panel */}
      <div className="min-w-0 lg:col-span-4 lg:col-start-9">
        <div className="lg:sticky lg:top-[120px]">
          {product.line && <p className="label-caps text-ink-60">{product.line}</p>}
          <h1 className="display mt-4 text-[44px] md:text-[56px]">{product.title}</h1>
          {product.subtitle && <p className="mt-2 text-ink-60">{product.subtitle}</p>}
          <p className="mt-6 text-[17px]" data-testid="product-price"><Price amount={price} /></p>
          <p className="mt-1 text-[12px] text-ink-60" data-testid="product-tax-note">{inclVat ? t("vatNote", { country: countryName ?? "" }) : t("dutiesNote")}</p>

          <fieldset className="mt-10">
            <legend className="label-caps">
              {t("colour")}: <span className="text-ink-60">{colour}</span>
            </legend>
            <div className="mt-4 flex flex-wrap gap-3">
              {product.colours.map((c) => {
                const anyStock = product.variants.some((v) => v.color === c.name && v.stock > 0);
                return (
                  <button
                    key={c.name}
                    type="button"
                    onClick={() => chooseColour(c.name)}
                    aria-pressed={c.name === colour}
                    aria-label={`${c.name}${anyStock ? "" : ` — ${t("soldOut")}`}`}
                    className={cn("relative size-9 rounded-full ring-offset-2 ring-offset-paper transition", c.name === colour ? "ring-1 ring-ink" : "ring-1 ring-transparent hover:ring-line")}
                  >
                    <span className="absolute inset-1 rounded-full ring-1 ring-ink/15" style={{ backgroundColor: c.hex }} />
                    {!anyStock && <span aria-hidden className="absolute left-1/2 top-1/2 h-px w-8 -translate-x-1/2 -translate-y-1/2 -rotate-45 bg-ink/60" />}
                  </button>
                );
              })}
            </div>
          </fieldset>

          {product.sizes.length > 0 && (
            <fieldset className="mt-8">
              <legend className="sr-only">{t("size")}</legend>
              <div className="flex items-center justify-between">
                <span aria-hidden className="label-caps">{t("size")}</span>
                {hasSizeGuide(product.category.slug) && <SizeGuide category={product.category.slug} />}
              </div>
              <div className="mt-4 grid grid-cols-5 gap-2">
                {product.sizes.map((s) => {
                  const v = product.variants.find((x) => x.color === colour && x.size === s);
                  const out = !v || v.stock <= 0;
                  return (
                    <button
                      key={s}
                      type="button"
                      onClick={() => { setSize(s); setStatus({ kind: "idle" }); }}
                      aria-pressed={s === size}
                      aria-label={out ? `${s} — ${t("soldOut")}` : s}
                      className={cn(
                        "h-11 border text-[13px] transition-colors",
                        s === size ? "border-ink bg-ink text-paper" : "border-line hover:border-ink",
                        out && "text-ink-30 line-through decoration-ink-30",
                      )}
                    >
                      {s}
                    </button>
                  );
                })}
              </div>
            </fieldset>
          )}

          <div className="mt-10" aria-live="polite">
            {variant?.lowStock && !soldOut && <p className="mb-4 text-[13px] text-warn">{t("lowStock")}</p>}
            {soldOut ? (
              status.kind === "notified" ? (
                <p className="text-[14px]">{t("notifyDone")}</p>
              ) : (
                <form onSubmit={onNotify} className="space-y-4">
                  <p className="text-[14px]">{t("soldOutBody")}</p>
                  <label htmlFor="notify-email" className="sr-only">{t("emailLabel")}</label>
                  <Input id="notify-email" name="email" type="email" required placeholder={t("emailLabel")} autoComplete="email" />
                  {bot.widget}
                  <Button type="submit" variant="outline" className="w-full" size="lg">{t("notifyMe")}</Button>
                </form>
              )
            ) : (
              <Button className="w-full" size="lg" disabled={needsSize || status.kind === "busy"} onClick={onAdd} data-testid="add-to-bag">
                {needsSize ? t("selectSize") : status.kind === "busy" ? t("adding") : t("addToBag")}
              </Button>
            )}
            {status.kind === "error" && <p role="alert" className="mt-3 text-[13px] text-danger">{status.message}</p>}
          </div>

          <div className="mt-6 flex items-center justify-between text-[13px]">
            <Link href="/client-care/appointment" className="link-hair">{t("bookAppointment")}</Link>
            <span className="text-ink-60">{t("complimentaryDelivery")}</span>
          </div>

          {variant && (
            <div className="mt-10 border-t border-line pt-6 text-[13px]">
              <p className="label-caps mb-3 text-ink-60">{t("measurements")}</p>
              <dl className="grid grid-cols-3 gap-y-3" aria-label={t("measurements")}>
              {MEASURE_KEYS.filter((k) => variant.measurements[k] !== undefined).map((k) => (
                <div key={k} className="flex flex-col">
                  <dt className="text-ink-60">{t(`measure.${k}`)}</dt>
                  <dd className="tabular">{String(variant.measurements[k])} {String(variant.measurements.unit ?? "")}</dd>
                </div>
              ))}
              </dl>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
