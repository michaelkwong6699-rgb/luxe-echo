import { z } from "zod";
import { ok } from "@/lib/http/api";
import { ORDER_FILTERS, listOrders } from "@/modules/orders/admin";
import { adminRoute } from "@/modules/staff/route";

const STATUSES = ["pending", "awaiting_payment", "paid", "qc_pending", "qc_sent", "packed", "shipped", "delivered", "cancelled", "refunded"] as const;
const query = z.object({ q: z.string().trim().max(100).optional(), status: z.enum(STATUSES).optional(), filter: z.enum(ORDER_FILTERS).optional(), page: z.coerce.number().int().min(1).max(10_000).default(1) });

export const GET = adminRoute(["orders.read", "qc", "shipping"], async (req) => ok(await listOrders(query.parse(Object.fromEntries(req.nextUrl.searchParams)))));
