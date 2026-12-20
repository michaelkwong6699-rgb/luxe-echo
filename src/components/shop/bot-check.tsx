"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useShop } from "./shop-provider";

/**
 * Cloudflare Turnstile for public forms (DESIGN.md §10). The widget only shows when Cloudflare needs the
 * visitor to interact; otherwise it runs silently. Without a site key (local development) it renders
 * nothing and sends no header. The server checks the token (src/lib/security/turnstile.ts).
 */
type TurnstileApi = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  reset: (id: string) => void;
  remove: (id: string) => void;
};
declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
let loading: Promise<void> | null = null;
function loadScript(): Promise<void> {
  if (window.turnstile) return Promise.resolve();
  loading ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = SCRIPT;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      loading = null;
      reject(new Error("turnstile_unavailable"));
    };
    document.head.appendChild(s);
  });
  return loading;
}

export function useBotCheck(action: string) {
  const { turnstileSiteKey: siteKey } = useShop();
  // A callback ref, so a widget that appears later (e.g. a sold-out size) still gets rendered.
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const widgetId = useRef<string | null>(null);
  const token = useRef<string | null>(null);
  const waiters = useRef<((t: string | null) => void)[]>([]);

  useEffect(() => {
    if (!siteKey || !el) return;
    let cancelled = false;
    const settle = (t: string | null) => waiters.current.splice(0).forEach((w) => w(t));
    loadScript()
      .then(() => {
        if (cancelled || !window.turnstile) return;
        widgetId.current = window.turnstile.render(el, {
          sitekey: siteKey,
          action,
          appearance: "interaction-only",
          callback: (t: string) => {
            token.current = t;
            settle(t);
          },
          "expired-callback": () => {
            token.current = null;
          },
          "error-callback": () => settle(null),
        });
      })
      .catch(() => settle(null));
    return () => {
      cancelled = true;
      if (widgetId.current) window.turnstile?.remove(widgetId.current);
      widgetId.current = null;
    };
  }, [siteKey, action, el]);

  /** Headers for the form's request; waits up to 15 s for the widget's token. */
  const headers = useCallback(async (): Promise<Record<string, string>> => {
    if (!siteKey) return {};
    const t = token.current ?? (await new Promise<string | null>((resolve) => {
      waiters.current.push(resolve);
      setTimeout(() => resolve(null), 15_000);
    }));
    return t ? { "X-Turnstile-Token": t } : {};
  }, [siteKey]);

  /** A token is good for one request: call after each submission. */
  const reset = useCallback(() => {
    token.current = null;
    if (widgetId.current) window.turnstile?.reset(widgetId.current);
  }, []);

  const widget = siteKey ? <div ref={setEl} className="mt-4 min-h-0" /> : null;
  return { widget, headers, reset };
}
