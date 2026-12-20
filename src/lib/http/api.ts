import { NextResponse, type NextRequest } from "next/server";
import type { ZodType } from "zod";
import { logger } from "@/lib/logger";

/** Uniform API envelopes (DESIGN.md §7.1). */
export const ok = <T>(data: T, init?: ResponseInit) =>
  NextResponse.json({ data }, { ...init, headers: { "Cache-Control": "no-store", ...init?.headers } });

export const fail = (status: number, code: string, message: string, fields?: Record<string, unknown>) =>
  NextResponse.json({ error: { code, message, ...(fields && { fields }) } }, { status, headers: { "Cache-Control": "no-store" } });

export async function parseJson<T>(req: NextRequest, schema: ZodType<T>): Promise<{ data: T } | { error: NextResponse }> {
  const body = await req.json().catch(() => undefined);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    const fields = parsed.error.issues.reduce<Record<string, string[]>>((acc, i) => {
      const k = i.path.join(".") || "_";
      (acc[k] ??= []).push(i.message);
      return acc;
    }, {});
    return { error: fail(422, "validation_failed", "Invalid input", fields) };
  }
  return { data: parsed.data };
}

export const clientIp = (req: NextRequest) => req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();

/** The request's id (set by the middleware), when called while handling a request. */
async function currentRequestId(): Promise<string | undefined> {
  try {
    const { headers } = await import("next/headers");
    return (await headers()).get("x-request-id") ?? undefined;
  } catch {
    return undefined;
  }
}

export function handleError(err: unknown, context: string) {
  void currentRequestId().then((requestId) => logger.error(`${context}.failed`, { err: err instanceof Error ? err : String(err), requestId }));
  return fail(500, "internal", "Something went wrong.");
}
