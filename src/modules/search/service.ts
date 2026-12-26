/**
 * Product search (DESIGN.md §6 /search, §7.4 search-reindex).
 * Talks to Meilisearch over its REST API (no client dependency). If Meilisearch is
 * unreachable, falls back to a Postgres ILIKE query so search never breaks the shop.
 */
import { db } from "@/lib/db";
import { logger } from "@/lib/logger";
import { fromMinor, toMinor } from "@/lib/currency";

const INDEX = "products";
const host = () => process.env.MEILI_HOST ?? "http://localhost:7700";
const headers = () => ({ "Content-Type": "application/json", Authorization: `Bearer ${process.env.MEILI_KEY ?? ""}` });

export interface SearchHit {
  slug: string;
  title: string;
  subtitle: string | null;
  category: string;
  price: string;
  image: string | null;
}

async function meili(path: string, init?: RequestInit) {
  const res = await fetch(`${host()}${path}`, { ...init, headers: { ...headers(), ...init?.headers }, signal: AbortSignal.timeout(1500) });
  if (!res.ok) throw new Error(`meili ${path} ${res.status}: ${await res.text()}`);
  return res.json();
}

export async function reindexProducts(): Promise<number> {
  const products = await db.product.findMany({
    where: { status: "active" },
    include: {
      category: { select: { slug: true, name: true } },
      variants: { select: { price: true, color: true } },
      media: { where: { role: "primary" }, include: { media: { select: { url: true } } }, take: 1 },
    },
  });
  const docs = products.map((p) => {
    const min = p.variants.map((v) => toMinor(v.price.toString())).reduce((a, b) => (b < a ? b : a), toMinor("999999"));
    return {
      id: p.id,
      slug: p.slug,
      title: p.title,
      subtitle: p.subtitle,
      line: p.collectionLine,
      category: p.category.slug,
      categoryName: p.category.name,
      material: p.material,
      description: p.description,
      colours: [...new Set(p.variants.map((v) => v.color).filter(Boolean))],
      price: fromMinor(min),
      priceMinor: Number(min),
      image: p.media[0]?.media.url ?? null,
    };
  });
  await meili(`/indexes/${INDEX}/settings`, {
    method: "PATCH",
    body: JSON.stringify({
      searchableAttributes: ["title", "subtitle", "line", "categoryName", "colours", "material", "description"],
      filterableAttributes: ["category"],
      sortableAttributes: ["priceMinor"],
      displayedAttributes: ["slug", "title", "subtitle", "category", "price", "image"],
    }),
  }).catch(async () => {
    await meili("/indexes", { method: "POST", body: JSON.stringify({ uid: INDEX, primaryKey: "id" }) });
  });
  await meili(`/indexes/${INDEX}/documents?primaryKey=id`, { method: "PUT", body: JSON.stringify(docs) });
  logger.info("search.reindexed", { count: docs.length });
  return docs.length;
}

async function dbSearch(q: string, limit: number): Promise<SearchHit[]> {
  const rows = await db.product.findMany({
    where: {
      status: "active",
      OR: [
        { title: { contains: q, mode: "insensitive" } },
        { subtitle: { contains: q, mode: "insensitive" } },
        { material: { contains: q, mode: "insensitive" } },
        { category: { name: { contains: q, mode: "insensitive" } } },
      ],
    },
    take: limit,
    include: {
      category: { select: { slug: true } },
      variants: { select: { price: true } },
      media: { where: { role: "primary" }, include: { media: { select: { url: true } } }, take: 1 },
    },
  });
  return rows.map((p) => ({
    slug: p.slug,
    title: p.title,
    subtitle: p.subtitle,
    category: p.category.slug,
    price: fromMinor(p.variants.map((v) => toMinor(v.price.toString())).reduce((a, b) => (b < a ? b : a))),
    image: p.media[0]?.media.url ?? null,
  }));
}

export async function searchProducts(q: string, limit = 12): Promise<{ hits: SearchHit[]; engine: "meilisearch" | "database" }> {
  const query = q.trim().slice(0, 100);
  if (!query) return { hits: [], engine: "meilisearch" };
  // The Vercel-only beta has no Meilisearch: go straight to the database.
  if (process.env.VERCEL && !process.env.MEILI_HOST) return { hits: await dbSearch(query, limit), engine: "database" };
  try {
    const res = (await meili(`/indexes/${INDEX}/search`, { method: "POST", body: JSON.stringify({ q: query, limit }) })) as { hits: SearchHit[] };
    return { hits: res.hits, engine: "meilisearch" };
  } catch (err) {
    logger.warn("search.meili_unavailable", { err: String(err) });
    return { hits: await dbSearch(query, limit), engine: "database" };
  }
}

export async function logQuery(query: string, locale: string, resultCount: number) {
  await db.searchQuery.create({ data: { query: query.slice(0, 100), locale, resultCount } }).catch(() => undefined);
}
