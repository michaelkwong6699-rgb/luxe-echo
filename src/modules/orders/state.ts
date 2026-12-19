import type { OrderStatus } from "@prisma/client";

/**
 * Order state machine (DESIGN.md §7.2):
 * pending → awaiting_payment → paid → qc_pending → qc_sent → packed → shipped → delivered,
 * with `cancelled` only before payment and `refunded` after it.
 */
const NEXT: Record<OrderStatus, readonly OrderStatus[]> = {
  pending: ["awaiting_payment", "cancelled"],
  awaiting_payment: ["paid", "cancelled"],
  paid: ["qc_pending", "refunded"],
  qc_pending: ["qc_sent", "refunded"],
  qc_sent: ["packed", "refunded"],
  packed: ["shipped", "refunded"],
  shipped: ["delivered", "refunded"],
  delivered: ["refunded"],
  cancelled: [],
  refunded: [],
};

export const canTransition = (from: OrderStatus, to: OrderStatus) => NEXT[from].includes(to);
export const nextStatuses = (from: OrderStatus) => NEXT[from];

/** Statuses after which payment has been taken. */
export const PAID_STATUSES: readonly OrderStatus[] = ["paid", "qc_pending", "qc_sent", "packed", "shipped", "delivered"];
