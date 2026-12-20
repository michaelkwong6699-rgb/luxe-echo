"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { CURRENCY_COOKIE, SUPPORTED_CURRENCIES, isCurrency, type CurrencyCode, type Rates } from "@/lib/currency";
import { EMPTY_CART, type CartDTO } from "@/modules/ordering/types";
import { COUNTRY_COOKIE, readCountryCookie } from "@/lib/country";
import type { ShippingCountry } from "@/modules/checkout/regions";

/* ── Currency (client-side so catalogue pages stay cacheable) ─────── */

const listeners = new Set<() => void>();
function readCurrency(): CurrencyCode {
  const m = document.cookie.match(new RegExp(`(?:^|; )${CURRENCY_COOKIE}=([A-Z]{3})`));
  return m && isCurrency(m[1]!) ? m[1] : "USD";
}
function subscribe(cb: () => void) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}
export function setCurrencyCookie(c: CurrencyCode) {
  document.cookie = `${CURRENCY_COOKIE}=${c}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
  listeners.forEach((l) => l());
}

/* ── Delivery country (EU prices include VAT) ─────────────────────── */

const readCountry = () => readCountryCookie(document.cookie);
export function setCountryCookie(c: ShippingCountry) {
  document.cookie = `${COUNTRY_COOKIE}=${c}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`;
  listeners.forEach((l) => l());
}

/* ── Context ──────────────────────────────────────────────────────── */

interface ShopState {
  currency: CurrencyCode;
  currencies: readonly CurrencyCode[];
  setCurrency: (c: CurrencyCode) => void;
  /** Delivery country chosen by the visitor, or null when unknown. */
  country: ShippingCountry | null;
  setCountry: (c: ShippingCountry) => void;
  /** Cloudflare Turnstile site key, or null when bot protection is off. */
  turnstileSiteKey: string | null;
  rates: Rates;
  cart: CartDTO;
  cartReady: boolean;
  cartOpen: boolean;
  openCart: () => void;
  closeCart: () => void;
  addItem: (variantId: string, quantity?: number) => Promise<{ ok: true } | { ok: false; message: string }>;
  updateItem: (itemId: string, quantity: number) => Promise<{ ok: boolean; message?: string }>;
  updateCart: (patch: { giftWrap?: boolean; giftMessage?: string | null; discountCode?: string | null }) => Promise<{ ok: boolean; message?: string }>;
  clearCart: () => Promise<void>;
}

const ShopContext = createContext<ShopState | null>(null);

async function call(url: string, init?: RequestInit): Promise<{ ok: true; cart: CartDTO } | { ok: false; message: string }> {
  try {
    const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json" }, credentials: "same-origin" });
    const json = await res.json();
    if (!res.ok) return { ok: false, message: json?.error?.message ?? "Something went wrong." };
    return { ok: true, cart: json.data as CartDTO };
  } catch {
    return { ok: false, message: "Something went wrong." };
  }
}

export function ShopProvider({ rates, turnstileSiteKey = null, children }: { rates: Rates; turnstileSiteKey?: string | null; children: ReactNode }) {
  const currency = useSyncExternalStore(subscribe, readCurrency, () => "USD" as CurrencyCode);
  const country = useSyncExternalStore(subscribe, readCountry, () => null);
  const [cart, setCart] = useState<CartDTO>(EMPTY_CART);
  const [cartReady, setCartReady] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);

  useEffect(() => {
    void call("/api/v1/cart").then((r) => {
      if (r.ok) setCart(r.cart);
      setCartReady(true);
    });
  }, []);

  const addItem = useCallback<ShopState["addItem"]>(async (variantId, quantity = 1) => {
    const r = await call("/api/v1/cart/items", { method: "POST", body: JSON.stringify({ variantId, quantity }) });
    if (!r.ok) return r;
    setCart(r.cart);
    setCartOpen(true);
    return { ok: true };
  }, []);

  const updateItem = useCallback<ShopState["updateItem"]>(async (itemId, quantity) => {
    const r = await call(`/api/v1/cart/items/${itemId}`, { method: "PATCH", body: JSON.stringify({ quantity }) });
    if (r.ok) setCart(r.cart);
    return r.ok ? { ok: true } : { ok: false, message: r.message };
  }, []);

  const updateCart = useCallback<ShopState["updateCart"]>(async (patch) => {
    const r = await call("/api/v1/cart", { method: "PATCH", body: JSON.stringify(patch) });
    if (r.ok) setCart(r.cart);
    return r.ok ? { ok: true } : { ok: false, message: r.message };
  }, []);

  const clearCart = useCallback<ShopState["clearCart"]>(async () => {
    const r = await call("/api/v1/cart", { method: "DELETE" });
    if (r.ok) setCart(r.cart);
  }, []);

  const value = useMemo<ShopState>(
    () => ({
      currency,
      currencies: SUPPORTED_CURRENCIES.filter((c) => c === "USD" || rates[c]),
      setCurrency: setCurrencyCookie,
      country,
      setCountry: setCountryCookie,
      turnstileSiteKey,
      rates,
      cart,
      cartReady,
      cartOpen,
      openCart: () => setCartOpen(true),
      closeCart: () => setCartOpen(false),
      addItem,
      updateItem,
      updateCart,
      clearCart,
    }),
    [currency, country, turnstileSiteKey, rates, cart, cartReady, cartOpen, addItem, updateItem, updateCart, clearCart],
  );

  return <ShopContext.Provider value={value}>{children}</ShopContext.Provider>;
}

export function useShop(): ShopState {
  const ctx = useContext(ShopContext);
  if (!ctx) throw new Error("useShop must be used inside <ShopProvider>");
  return ctx;
}
