import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader, StatusPill } from "@/components/admin/ui";
import { MediaManager } from "@/components/admin/products/media-manager";
import { ProductForm } from "@/components/admin/products/product-form";
import { productFormOptions } from "@/components/admin/products/load";
import { VariantsEditor } from "@/components/admin/products/variants-editor";
import { getProductForEdit } from "@/modules/catalog/admin";
import { requireStaffPage } from "@/modules/staff/guard";

const s = (v: unknown) => (v === null || v === undefined ? "" : String(v));

export default async function EditProductPage({ params }: { params: Promise<{ id: string }> }) {
  await requireStaffPage("products");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const [p, opts] = await Promise.all([getProductForEdit(id), productFormOptions()]);
  if (!p) notFound();
  return (
    <div className="space-y-8">
      <PageHeader
        eyebrow="Catalogue"
        title={p.title}
        actions={p.status === "active" ? <Link className="link-hair text-[13px]" href={`/en/products/${p.slug}`} target="_blank">View in shop</Link> : null}
      >
        <span className="flex items-center gap-3"><StatusPill status={p.status} /> <span>{p.slug}</span></span>
      </PageHeader>
      <ProductForm
        productId={p.id}
        {...opts}
        initial={{
          title: p.title, slug: p.slug, subtitle: s(p.subtitle), description: p.description, status: p.status, categoryId: p.categoryId,
          collectionLine: s(p.collectionLine), material: s(p.material), origin: s(p.origin), atelier: s(p.atelier), craftHours: s(p.craftHours),
          editionSize: s(p.editionSize), careInstructions: s(p.careInstructions), seoTitle: s(p.seoTitle), seoDescription: s(p.seoDescription),
          qcChecklist: (p.qcChecklist as { id: number; label: string }[] | null) ?? [], collectionIds: p.collections.map((c) => c.collectionId),
        }}
      />
      <VariantsEditor
        productId={p.id}
        initial={p.variants.map((v) => ({
          id: v.id, sku: v.sku, size: s(v.size), color: s(v.color), colorHex: s(v.colorHex), price: v.price.toFixed(2), compareAtPrice: v.compareAtPrice?.toFixed(2) ?? "",
          cost: v.cost?.toFixed(2) ?? "", stock: String(v.stock), lowStockThreshold: String(v.lowStockThreshold), weightGrams: s(v.weightGrams), barcode: s(v.barcode),
          measurements: JSON.stringify(v.measurements ?? {}), orders: v._count.orderItems,
        }))}
      />
      <MediaManager productId={p.id} initial={p.media.map((m) => ({ id: m.id, url: m.media.url, alt: (m.media.alt as { en?: string } | null)?.en ?? "", role: m.role, color: s(m.color) }))} />
    </div>
  );
}
