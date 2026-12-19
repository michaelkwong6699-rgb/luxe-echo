import Image from "next/image";
import Link from "next/link";
import { z } from "zod";
import { buttonVariants } from "@/components/ui/button";
import { PageHeader, Pagination, Pill, StatusPill, Table, inputCls } from "@/components/admin/ui";
import { CsvPanel } from "@/components/admin/csv-panel";
import { formatMoney } from "@/lib/currency";
import { listProducts } from "@/modules/catalog/admin";
import { requireStaffPage } from "@/modules/staff/guard";

const query = z.object({
  q: z.string().trim().max(100).optional().catch(undefined),
  status: z.enum(["draft", "active", "archived"]).optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(10_000).catch(1).default(1),
});

export default async function ProductsPage({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  await requireStaffPage("products");
  const q = query.parse(await searchParams);
  const { rows, total, pages } = await listProducts(q);
  const href = (page: number) => `/admin/products?${new URLSearchParams({ ...(q.q && { q: q.q }), ...(q.status && { status: q.status }), page: String(page) })}`;
  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Catalogue" title="Products" actions={<Link href="/admin/products/new" className={buttonVariants({ size: "sm" })}>New product</Link>}>
        {total} {total === 1 ? "product" : "products"}
      </PageHeader>
      <form className="flex flex-wrap items-end gap-3" action="/admin/products">
        <label className="w-72">
          <span className="sr-only">Search</span>
          <input name="q" defaultValue={q.q} placeholder="Title, slug or SKU" className={inputCls} />
        </label>
        <label>
          <span className="sr-only">Status</span>
          <select name="status" defaultValue={q.status ?? ""} className={inputCls}>
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="draft">Draft</option>
            <option value="archived">Archived</option>
          </select>
        </label>
        <button className={buttonVariants({ variant: "outline", size: "sm" })}>Filter</button>
      </form>
      <Table>
        <thead>
          <tr><th className="w-16" /><th>Product</th><th>Category</th><th>Status</th><th>Price</th><th>Stock</th></tr>
        </thead>
        <tbody>
          {rows.map((p) => {
            const prices = p.variants.map((v) => Number(v.price));
            const stock = p.variants.reduce((n, v) => n + v.stock, 0);
            const low = p.variants.some((v) => v.stock <= v.lowStockThreshold);
            const img = p.media[0]?.media;
            return (
              <tr key={p.id} data-testid="product-row">
                <td>{img ? <Image src={img.url} alt="" width={48} height={60} className="h-[60px] w-12 object-cover" /> : <div className="h-[60px] w-12 bg-ivory" />}</td>
                <td>
                  <Link href={`/admin/products/${p.id}`} className="link-hair">{p.title}</Link>
                  <p className="mt-0.5 text-[12px] text-ink-60">{p.slug}</p>
                </td>
                <td>{p.category.name}</td>
                <td><StatusPill status={p.status} /></td>
                <td className="tabular-nums">{prices.length ? formatMoney(String(Math.min(...prices)), "USD") : "—"}</td>
                <td className="tabular-nums">{stock} {low && <Pill tone="warn">Low</Pill>}</td>
              </tr>
            );
          })}
          {!rows.length && (
            <tr><td colSpan={6} className="py-10 text-center text-ink-60">No products match. <Link href="/admin/products" className="link-hair">Clear filters</Link></td></tr>
          )}
        </tbody>
      </Table>
      <Pagination page={q.page} pages={pages} href={href} />
      <CsvPanel kind="products" />
    </div>
  );
}
