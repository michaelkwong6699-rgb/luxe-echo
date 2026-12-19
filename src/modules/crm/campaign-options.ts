import { db } from "@/lib/db";

/** Choices for the campaign editor: segments to send to and active products for product blocks. */
export async function campaignOptions() {
  const [segments, products] = await Promise.all([
    db.segment.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, memberCount: true } }),
    db.product.findMany({ where: { status: "active" }, orderBy: { title: "asc" }, select: { slug: true, title: true } }),
  ]);
  return { segments, products };
}
