"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/lib/i18n/navigation";
import { useShop } from "../shop-provider";
import { Price } from "../price";
import type { CartLineDTO } from "@/modules/ordering/types";
import { cn } from "@/lib/utils";

function Line({ line, compact }: { line: CartLineDTO; compact?: boolean }) {
  const t = useTranslations("bag");
  const { updateItem } = useShop();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function setQty(q: number) {
    setBusy(true);
    setError(null);
    const r = await updateItem(line.id, q);
    if (!r.ok) setError(r.message ?? null);
    setBusy(false);
  }

  return (
    <li className={cn("grid grid-cols-[88px_1fr] gap-5 py-6", !compact && "md:grid-cols-[120px_1fr]")} data-testid="bag-line">
      <Link href={`/products/${line.slug}`} className="block aspect-[4/5] overflow-hidden bg-bone">
        {line.image && (
          // eslint-disable-next-line @next/next/no-img-element -- small thumbnail of a placeholder SVG
          <img src={line.image.url} alt={line.image.alt} className="h-full w-full object-cover" loading="lazy" />
        )}
      </Link>
      <div className="flex flex-col">
        <div className="flex items-start justify-between gap-4">
          <div>
            <Link href={`/products/${line.slug}`} className="font-display text-[20px] leading-tight">
              {line.title}
            </Link>
            <p className="mt-1 text-[13px] text-ink-60">
              {[line.color, line.size && `${t("size")} ${line.size}`].filter(Boolean).join(" · ")}
            </p>
          </div>
          <Price amount={line.lineTotal} className="text-[13px]" />
        </div>
        <div className="mt-auto flex items-center justify-between pt-4">
          <div className="flex items-center border border-line" role="group" aria-label={t("quantity")}>
            <button type="button" className="size-9 disabled:opacity-30" aria-label={t("decrease")} disabled={busy} onClick={() => setQty(line.quantity - 1)}>
              −
            </button>
            <span className="tabular w-8 text-center text-[13px]" aria-live="polite">{line.quantity}</span>
            <button type="button" className="size-9 disabled:opacity-30" aria-label={t("increase")} disabled={busy || line.quantity >= Math.min(5, line.stock)} onClick={() => setQty(line.quantity + 1)}>
              +
            </button>
          </div>
          <button type="button" className="label-caps link-hair text-ink-60" disabled={busy} onClick={() => setQty(0)}>
            {t("remove")}
          </button>
        </div>
        {error && <p role="alert" className="mt-2 text-[12px] text-danger">{error}</p>}
      </div>
    </li>
  );
}

export function CartLines({ compact }: { compact?: boolean }) {
  const { cart } = useShop();
  return (
    <ul className="divide-y divide-line">
      {cart.items.map((l) => (
        <Line key={l.id} line={l} compact={compact} />
      ))}
    </ul>
  );
}
