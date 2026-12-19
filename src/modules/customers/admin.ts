import { Prisma } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { csvRecords, toCsv } from "@/lib/csv";
import { AdminError } from "@/lib/http/admin-error";
import { audit, changes } from "../staff/audit";

/** Admin client records (DESIGN.md §9): search, profile, tags and notes, CSV in and out. */
export interface Actor {
  id: string;
  ip: string | null;
}

const LOCALES = ["en", "de", "fr", "es", "it", "nl"] as const;
const CURRENCIES = ["USD", "EUR", "GBP", "CHF"] as const;
const optText = (max: number) => z.string().trim().max(max).nullish().transform((v) => (v ? v : null));

export const tagSchema = z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9 _-]{0,31}$/, "Tags: letters, numbers, spaces, - and _ (up to 32)");

export const customerUpdateSchema = z.object({
  firstName: optText(80),
  lastName: optText(80),
  phone: z.string().trim().max(32).regex(/^[+0-9 ()-]*$/, "Digits, spaces, +, - and brackets only").nullish().transform((v) => (v ? v : null)),
  locale: z.enum(LOCALES),
  currency: z.enum(CURRENCIES),
  tags: z.array(tagSchema).max(20).transform((t) => [...new Set(t)].sort()),
  notes: optText(5000),
});
export type CustomerUpdate = z.infer<typeof customerUpdateSchema>;

export async function listCustomers(opts: { q?: string; tag?: string; page: number; perPage?: number }) {
  const perPage = opts.perPage ?? 25;
  const q = opts.q?.trim();
  const where: Prisma.CustomerWhereInput = {
    deletedAt: null,
    ...(opts.tag && { tags: { has: opts.tag } }),
    ...(q && { OR: [{ email: { contains: q.toLowerCase() } }, { firstName: { contains: q, mode: "insensitive" } }, { lastName: { contains: q, mode: "insensitive" } }, { phone: { contains: q } }] }),
  };
  const [total, rows] = await Promise.all([
    db.customer.count({ where }),
    db.customer.findMany({ where, orderBy: { createdAt: "desc" }, skip: (opts.page - 1) * perPage, take: perPage }),
  ]);
  return { total, pages: Math.max(1, Math.ceil(total / perPage)), rows };
}

export async function getCustomerForAdmin(id: string) {
  return db.customer.findFirst({
    where: { id, deletedAt: null },
    include: {
      addresses: { orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }] },
      orders: { orderBy: { createdAt: "desc" }, take: 50, select: { id: true, number: true, status: true, grandTotal: true, currency: true, createdAt: true } },
      consents: { orderBy: { createdAt: "desc" }, take: 10 },
      appointments: { orderBy: { startsAt: "desc" }, take: 5 },
    },
  });
}

export async function updateCustomer(id: string, input: CustomerUpdate, actor: Actor) {
  await db.$transaction(async (tx) => {
    const before = await tx.customer.findFirst({ where: { id, deletedAt: null } });
    if (!before) throw new AdminError("not_found", "Client not found.", 404);
    await tx.customer.update({ where: { id }, data: input });
    const diff = changes(before as unknown as Record<string, unknown>, input as Record<string, unknown>);
    // Notes can hold personal detail: the audit records that they changed, not what they say.
    if (diff.notes) diff.notes = { from: "…", to: "…" };
    if (Object.keys(diff).length) await audit({ actorId: actor.id, action: "customer.updated", entity: "customer", entityId: id, diff: diff as Prisma.InputJsonValue, ip: actor.ip }, tx);
  });
}

// ---------------------------------------------------------------- CSV

/**
 * One row per client. Import adds or updates clients by email and never deletes. Marketing consent is
 * exported for reference but never imported: consent comes only from the client (double opt-in, DESIGN.md §11).
 * Order count, lifetime value and dates are read-only and ignored on import.
 */
export const CUSTOMER_CSV_COLUMNS = ["email", "first_name", "last_name", "phone", "locale", "currency", "tags", "notes", "accepts_marketing", "order_count", "lifetime_value", "created_at"] as const;

export async function exportCustomersCsv() {
  const rows = await db.customer.findMany({ where: { deletedAt: null }, orderBy: { email: "asc" } });
  return toCsv(CUSTOMER_CSV_COLUMNS, rows.map((c) => [c.email, c.firstName, c.lastName, c.phone, c.locale, c.currency, c.tags.join("|"), c.notes, c.acceptsMarketing ? "yes" : "no", c.orderCount, c.lifetimeValue.toFixed(2), c.createdAt.toISOString()]));
}

export interface CustomerImportReport {
  created: number;
  updated: number;
  unchanged: number;
  errors: { row: number; message: string }[];
}

const rowSchema = customerUpdateSchema.extend({ email: z.email().max(254).transform((e) => e.toLowerCase()) });

export async function importCustomersCsv(text: string, opts: { dryRun: boolean }, actor: Actor): Promise<CustomerImportReport> {
  const report: CustomerImportReport = { created: 0, updated: 0, unchanged: 0, errors: [] };
  let parsed;
  try {
    parsed = csvRecords(text);
  } catch (err) {
    report.errors.push({ row: 0, message: err instanceof Error ? err.message : String(err) });
    return report;
  }
  if (!parsed.header.includes("email")) {
    report.errors.push({ row: 1, message: "Missing column: email" });
    return report;
  }
  const seen = new Map<string, number>();
  const valid: { row: number; data: z.infer<typeof rowSchema>; present: Set<string> }[] = [];
  parsed.records.forEach((r, i) => {
    const row = i + 2;
    const res = rowSchema.safeParse({
      email: r.email?.trim(), firstName: r.first_name, lastName: r.last_name, phone: r.phone,
      locale: r.locale?.trim() || "en", currency: r.currency?.trim().toUpperCase() || "USD",
      tags: (r.tags ?? "").split("|").map((t) => t.trim()).filter(Boolean), notes: r.notes,
    });
    if (!res.success) return report.errors.push({ row, message: res.error.issues.map((x) => `${x.path.join(".") || "row"}: ${x.message}`).join("; ") });
    if (seen.has(res.data.email)) return report.errors.push({ row, message: `${res.data.email} also appears on row ${seen.get(res.data.email)}` });
    seen.set(res.data.email, row);
    valid.push({ row, data: res.data, present: new Set(parsed.header) });
  });
  if (report.errors.length) return report;

  const run = async (tx: Prisma.TransactionClient) => {
    const existing = new Map((await tx.customer.findMany({ where: { email: { in: [...seen.keys()] } } })).map((c) => [c.email, c]));
    for (const { data, present } of valid) {
      const { email, ...fields } = data;
      // A column missing from the file leaves that field as it is.
      const map: Record<string, keyof typeof fields> = { first_name: "firstName", last_name: "lastName", phone: "phone", locale: "locale", currency: "currency", tags: "tags", notes: "notes" };
      const update = Object.fromEntries(Object.entries(map).filter(([col]) => present.has(col)).map(([, k]) => [k, fields[k]])) as Partial<typeof fields>;
      const prev = existing.get(email);
      if (!prev) {
        await tx.customer.create({ data: { email, ...fields } });
        report.created++;
      } else if (prev.deletedAt) {
        throw new AdminError("deleted_client", `${email} belongs to an erased account and cannot be re-imported.`, 422);
      } else if (Object.keys(changes(prev as unknown as Record<string, unknown>, update as Record<string, unknown>)).length) {
        await tx.customer.update({ where: { id: prev.id }, data: update });
        report.updated++;
      } else report.unchanged++;
    }
    await audit({ actorId: actor.id, action: "customer.csv_imported", entity: "customer", diff: { created: report.created, updated: report.updated, unchanged: report.unchanged }, ip: actor.ip }, tx);
  };
  try {
    if (opts.dryRun) {
      await db.$transaction(async (tx) => { await run(tx); throw new DryRun(); }, { timeout: 60_000 }).catch((e) => { if (!(e instanceof DryRun)) throw e; });
    } else await db.$transaction(run, { timeout: 60_000 });
  } catch (err) {
    if (err instanceof AdminError) report.errors.push({ row: 0, message: err.message });
    else throw err;
  }
  return report;
}

class DryRun extends Error {}
