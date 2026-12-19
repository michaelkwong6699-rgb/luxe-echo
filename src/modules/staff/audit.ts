import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";

export interface AuditEntry {
  actorId: string | null;
  action: string;
  entity: string;
  entityId?: string | null;
  diff?: Prisma.InputJsonValue;
  ip?: string | null;
}

/** Every admin write records who did what to which entity (DESIGN.md §0.5, §9). Pass the transaction so it commits with the change. */
export async function audit(entry: AuditEntry, tx: Prisma.TransactionClient = db) {
  await tx.auditLog.create({
    data: { actorId: entry.actorId, action: entry.action, entity: entry.entity, entityId: entry.entityId ?? null, diff: entry.diff, ip: entry.ip ?? null },
  });
}

/** Field-level before/after for the fields that changed (Decimals and dates compared by their JSON form). */
export function changes<T extends Record<string, unknown>>(before: T, after: Partial<T>): Record<string, { from: unknown; to: unknown }> {
  const json = (x: unknown) => (x === undefined ? null : JSON.parse(JSON.stringify(x)));
  const out: Record<string, { from: unknown; to: unknown }> = {};
  for (const [k, v] of Object.entries(after)) {
    if (v === undefined) continue;
    const from = json(before[k]), to = json(v);
    if (JSON.stringify(from) !== JSON.stringify(to)) out[k] = { from, to };
  }
  return out;
}
