import { useTranslations } from "next-intl";
import { Link } from "@/lib/i18n/navigation";
import { Price } from "./price";
import type { ProductCardDTO } from "@/modules/catalog/types";
import { MediaImage } from "./media-image";
import { cn } from "@/lib/utils";

export function ProductCard({ product, className, priority }: { product: ProductCardDTO; className?: string; priority?: boolean }) {
  const t = useTranslations("product");
  return (
    <article className={cn("group relative", className)}>
      <Link href={`/products/${product.slug}`} className="block focus-visible:outline-offset-4">
        <div className="relative aspect-[4/5] overflow-hidden bg-bone">
          {product.image && (
            <MediaImage
              src={product.image.url}
              alt={product.image.alt}
              width={product.image.width}
              height={product.image.height}
              priority={priority}
              className="transition-transform duration-[var(--dur-slow)] ease-luxe-slow group-hover:scale-[1.03]"
            />
          )}
          {product.soldOut && <span className="label-caps absolute left-4 top-4 bg-paper/90 px-2 py-1 text-[10px]">{t("soldOut")}</span>}
          {product.hoverImage && (
            <div className="absolute inset-0 opacity-0 transition-opacity duration-[var(--dur-slow)] ease-luxe-slow group-hover:opacity-100">
              <MediaImage src={product.hoverImage.url} alt="" width={product.hoverImage.width} height={product.hoverImage.height} />
            </div>
          )}
        </div>
        <div className="mt-5 flex items-start justify-between gap-4">
          <div>
            <h3 className="font-display text-[22px] leading-tight">{product.title}</h3>
            {product.subtitle && <p className="mt-1 text-[13px] text-ink-60">{product.subtitle}</p>}
          </div>
          <Price amount={product.price} className="shrink-0 pt-1 text-[13px]" />
        </div>
      </Link>
      {product.swatches.length > 1 && (
        <div className="mt-3 flex items-center gap-2" aria-label={t("colours", { count: product.colourCount })}>
          {product.swatches.slice(0, 4).map((hex) => (
            <span key={hex} className="size-2.5 rounded-full ring-1 ring-ink/15" style={{ backgroundColor: hex }} />
          ))}
          <span className="sr-only">{t("colours", { count: product.colourCount })}</span>
        </div>
      )}
    </article>
  );
}
