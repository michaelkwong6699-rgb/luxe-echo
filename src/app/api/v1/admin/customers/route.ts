import { z } from "zod";
import { ok } from "@/lib/http/api";
import { listCustomers } from "@/modules/customers/admin";
import { adminRoute } from "@/modules/staff/route";

const query = z.object({ q: z.string().trim().max(100).optional(), tag: z.string().trim().max(32).optional(), page: z.coerce.number().int().min(1).max(10_000).default(1) });

export const GET = adminRoute("customers", async (req) => ok(await listCustomers(query.parse(Object.fromEntries(req.nextUrl.searchParams)))));
