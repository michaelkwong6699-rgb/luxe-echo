import { TechnicalPaymentError, PaymentRejectedError } from "./types";

/** Fetch with a timeout that classifies failures: network/timeout/5xx → technical, 4xx → rejected. */
export async function pspFetch(url: string, init: RequestInit & { timeoutMs?: number }) {
  let res: Response;
  try {
    res = await fetch(url, { ...init, signal: AbortSignal.timeout(init.timeoutMs ?? 10_000) });
  } catch (err) {
    throw new TechnicalPaymentError(`PSP unreachable: ${String(err)}`);
  }
  if (res.status >= 500 || res.status === 429) throw new TechnicalPaymentError(`PSP returned ${res.status}`);
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) {
    const err = (body.error ?? {}) as { message?: string; code?: string };
    throw new PaymentRejectedError(err.message ?? `PSP returned ${res.status}`, err.code);
  }
  return body;
}
