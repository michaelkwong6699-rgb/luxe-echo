import { db } from "@/lib/db";

const cardInclude = {
  variants: { select: { price: true, currency: true, colorHex: true, stock: true }, orderBy: { position: "asc" as const } },
  media: {
    orderBy: { position: "asc" as const },
    take: 2,
    where: { role: { in: ["primary", "secondary"] } },
    select: { role: true, media: { select: { url: true, alt: true, width: true, height: true } } },
  },
};

export function findActiveProductsInCollection(collectionSlug: string, take: number) {
  return db.product.findMany({
    where: { status: "active", collections: { some: { collection: { slug: collectionSlug } } } },
    orderBy: [{ publishedAt: "desc" }, { title: "asc" }],
    take,
    include: cardInclude,
  });
}

export function findCategoryFeature(categorySlug: string) {
  return db.product.findFirst({
    where: { status: "active", category: { slug: categorySlug } },
    orderBy: [{ craftHours: "desc" }],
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

export type ProductWithCard = NonNullable<Awaited<ReturnType<typeof findCategoryFeature>>>;
