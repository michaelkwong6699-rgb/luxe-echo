"use client";

export interface AdminResult<T> {
  ok: boolean;
  data?: T;
  error?: { code: string; message: string; fields?: Record<string, string[]> };
}

/** JSON call to the admin API. A lapsed session sends the browser to sign in again. */
export async function adminFetch<T = unknown>(url: string, method: "GET" | "POST" | "PATCH" | "PUT" | "DELETE" = "GET", body?: unknown): Promise<AdminResult<T>> {
  try {
    const res = await fetch(url, {
      method,
      headers: body instanceof FormData || body === undefined ? undefined : { "Content-Type": "application/json" },
      body: body instanceof FormData ? body : body === undefined ? undefined : JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    if (res.status === 401) {
      window.location.assign(`/admin/login?expired=1`);
      return { ok: false, error: { code: "unauthenticated", message: "Your session has ended." } };
    }
    if (!res.ok) return { ok: false, error: json.error ?? { code: "error", message: `Request failed (${res.status}).` } };
    return { ok: true, data: json.data as T };
  } catch {
    return { ok: false, error: { code: "network", message: "Network error. Please try again." } };
  }
}
