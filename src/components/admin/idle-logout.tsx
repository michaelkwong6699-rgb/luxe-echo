"use client";

import { useEffect } from "react";

/** Signs out after the idle limit with no keyboard, pointer or scroll activity. The server enforces the same limit. */
export function IdleLogout({ minutes }: { minutes: number }) {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const expire = () => {
      void fetch("/api/v1/admin/auth/logout", { method: "POST" }).finally(() => window.location.assign("/admin/login?expired=1"));
    };
    const reset = () => {
      clearTimeout(timer);
      timer = setTimeout(expire, minutes * 60_000);
    };
    const events = ["keydown", "pointerdown", "scroll", "visibilitychange"] as const;
    events.forEach((e) => window.addEventListener(e, reset, { passive: true }));
    reset();
    return () => {
      clearTimeout(timer);
      events.forEach((e) => window.removeEventListener(e, reset));
    };
  }, [minutes]);
  return null;
}
