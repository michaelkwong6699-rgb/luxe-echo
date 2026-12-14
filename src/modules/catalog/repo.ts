import { db } from "@/lib/db";

const cardInclude = {
  variants: {
    select: { price: true, currency: true, colorHex: true, color: true, size: true, stock: true },
    orderBy: { position: "asc" as const },
  },
  media: {
    orderBy: { position: "asc" as const },
    take: 2,
    where: { role: { in: ["primary", "secondary"] } },
    select: { role: true, media: { select: { url: true, alt: true, width: true, height: true } } },
  },
  category: { select: { slug: true } },
};

export function findActiveProductsInCollection(collectionSlug: string, take?: number) {
  return db.product.findMany({
    where: { status: "active", collections: { some: { collection: { slug: collectionSlug } } } },
    orderBy: [{ publishedAt: "desc" }, { title: "asc" }],
    take,
    include: cardInclude,
  });
}

export function findActiveProductsInCategory(categorySlug: string) {
  return db.product.findMany({
    where: { status: "active", category: { slug: categorySlug } },
    orderBy: [{ publishedAt: "desc" }, { title: "asc" }],
    include: cardInclude,
  });
}

export function findAllActiveProducts() {
  return db.product.findMany({
    where: { status: "active" },
    orderBy: [{ publishedAt: "desc" }, { title: "asc" }],
    include: cardInclude,
  });
}

export function findCategory(slug: string) {
  return db.category.findUnique({ where: { slug } });
}

export function findCollection(slug: string) {
  return db.collection.findFirst({ where: { slug, isActive: true } });
}

export function findCategoryFeature(categorySlug: string) {
  return db.product.findFirst({
    where: { status: "active", category: { slug: categorySlug } },
    orderBy: [{ craftHours: "desc" }],
    include: cardInclude,
  });
}

export function findProductBySlug(slug: string) {
  return db.product.findFirst({
    where: { slug, status: "active" },
    include: {
      category: { select: { slug: true, name: true } },
      variants: { orderBy: { position: "asc" } },
      media: { orderBy: { position: "asc" }, include: { media: true } },
      reviews: { where: { status: "approved" }, orderBy: { createdAt: "desc" }, take: 20 },
    },
  });
}

export function findRelated(productId: string, categoryId: string, take = 4) {
  return db.product.findMany({
    where: { status: "active", categoryId, NOT: { id: productId } },
    orderBy: [{ publishedAt: "desc" }],
    take,
    include: cardInclude,
  });
}

export function findApprovedReviewsWithPhotos(take: number) {
  return db.review.findMany({
    where: { status: "approved", verified: true, NOT: { photos: { isEmpty: true } } },
    orderBy: [{ rating: "desc" }, { createdAt: "desc" }],
    take,
    include: { product: { select: { title: true, slug: true } } },
  });
}

export function findRates() {
  return db.currencyRate.findMany({ where: { base: "USD" } });
}

export type ProductWithCard = NonNullable<Awaited<ReturnType<typeof findCategoryFeature>>>;
export type ProductDetail = NonNullable<Awaited<ReturnType<typeof findProductBySlug>>>;
