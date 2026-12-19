import { TechnicalPaymentError, PaymentRejectedError } from "./types";

/** Pulls a readable message and code out of Stripe, PayPal, Mollie and Infini error bodies. */
export function pspError(body: Record<string, unknown>, status: number) {
  const stripe = body.error as { message?: string; code?: string } | undefined;
  if (stripe && typeof stripe === "object") return { message: stripe.message ?? `PSP returned ${status}`, code: stripe.code };
  const details = body.details as { issue?: string; description?: string }[] | undefined;
  if (Array.isArray(details) && details[0]) return { message: details[0].description ?? String(body.message ?? status), code: details[0].issue };
  // Mollie: { title, detail }. Infini: { code: 40006, message, detail }.
  if (typeof body.detail === "string") return { message: body.detail, code: typeof body.title === "string" ? body.title : typeof body.code === "number" ? String(body.code) : undefined };
  return { message: typeof body.message === "string" ? body.message : `PSP returned ${status}`, code: typeof body.name === "string" ? body.name : undefined };
}

/** Fetch with a timeout that classifies failures: network/timeout/5xx/429 → technical, other 4xx → rejected. */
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
    const { message, code } = pspError(body, res.status);
    throw new PaymentRejectedError(message, code, res.status);
  }
  return body;
}
