import { db } from "@/lib/db";
import { PAID_STATUSES } from "../orders/state";

const top = (m: Map<string, number>, n = 3) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, c]) => ({ value: k, count: c }));

/**
 * Customer 360 (DESIGN.md §8): what the client buys and how they engage, for the admin client page.
 * Everything is derived from orders, tickets, appointments and campaign recipients; nothing is stored twice.
 */
export async function customer360(customerId: string, email: string) {
  const paid = { customerId, status: { in: [...PAID_STATUSES] } };
  const [items, returned, firstOrder, lastOrder, tickets, appointments, engagement, leads] = await Promise.all([
    db.orderItem.findMany({ where: { order: paid }, select: { quantity: true, variant: { select: { size: true, color: true, product: { select: { material: true, category: { select: { name: true } } } } } } } }),
    db.returnItem.aggregate({ where: { orderItem: { order: { customerId } }, return: { status: { notIn: ["rejected", "cancelled"] } } }, _sum: { quantity: true } }),
    db.order.findFirst({ where: paid, orderBy: { createdAt: "asc" }, select: { createdAt: true } }),
    db.order.findFirst({ where: paid, orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
    db.ticket.findMany({ where: { OR: [{ customerId }, { email }] }, orderBy: { createdAt: "desc" }, take: 10, select: { id: true, number: true, subject: true, status: true, createdAt: true } }),
    db.appointment.findMany({ where: { OR: [{ customerId }, { email }] }, orderBy: { startsAt: "desc" }, take: 10, select: { id: true, topic: true, status: true, startsAt: true } }),
    db.campaignRecipient.findMany({ where: { email, status: "sent" }, orderBy: { sentAt: "desc" }, take: 200, select: { openedAt: true, clickedAt: true, sentAt: true, campaign: { select: { id: true, name: true } } } }),
    db.lead.findMany({ where: { OR: [{ customerId }, { email }] }, orderBy: { createdAt: "desc" }, take: 5, select: { id: true, stage: true, interest: true, value: true } }),
  ]);
  const sizes = new Map<string, number>();
  const colours = new Map<string, number>();
  const materials = new Map<string, number>();
  const categories = new Map<string, number>();
  let units = 0;
  for (const i of items) {
    units += i.quantity;
    const v = i.variant;
    if (!v) continue;
    if (v.size) sizes.set(`${v.product.category.name}: ${v.size}`, (sizes.get(`${v.product.category.name}: ${v.size}`) ?? 0) + i.quantity);
    if (v.color) colours.set(v.color, (colours.get(v.color) ?? 0) + i.quantity);
    if (v.product.material) materials.set(v.product.material, (materials.get(v.product.material) ?? 0) + i.quantity);
    categories.set(v.product.category.name, (categories.get(v.product.category.name) ?? 0) + i.quantity);
  }
  const returnedUnits = returned._sum.quantity ?? 0;
  const sent = engagement.length;
  const opened = engagement.filter((e) => e.openedAt).length;
  const clicked = engagement.filter((e) => e.clickedAt).length;
  return {
    units,
    returnRate: units ? returnedUnits / units : null,
    firstOrderAt: firstOrder?.createdAt ?? null,
    lastOrderAt: lastOrder?.createdAt ?? null,
    sizes: top(sizes, 4), colours: top(colours), materials: top(materials), categories: top(categories),
    tickets, appointments, leads: leads.map((l) => ({ ...l, value: l.value?.toFixed(2) ?? null })),
    email: { sent, opened, clicked, openRate: sent ? opened / sent : null, clickRate: sent ? clicked / sent : null, recent: engagement.slice(0, 5).map((e) => ({ campaign: e.campaign, sentAt: e.sentAt, opened: !!e.openedAt, clicked: !!e.clickedAt })) },
  };
}
