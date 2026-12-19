"use client";

import { useState } from "react";
import type { AdminResult } from "@/components/admin/fetch";

export type Msg = { tone: "ok" | "err"; text: string } | null;

/** The first useful message from an admin API error. */
export function errorText(res: AdminResult<unknown>, fallback = "Something went wrong.") {
  const fields = res.error?.fields;
  if (fields) {
    const [k, v] = Object.entries(fields)[0] ?? [];
    if (v?.[0]) return k && k !== "_" ? `${k}: ${v[0]}` : v[0];
  }
  return res.error?.message ?? fallback;
}

export function Notice({ msg, testId }: { msg: Msg; testId?: string }) {
  if (!msg) return null;
  return <p role={msg.tone === "err" ? "alert" : "status"} data-testid={testId} className={msg.tone === "err" ? "text-[13px] text-danger" : "text-[13px] text-success"}>{msg.text}</p>;
}

/** Runs one request at a time and records its outcome as a message. */
export function useRunner() {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  async function run<T>(fn: () => Promise<AdminResult<T>>, ok?: string): Promise<AdminResult<T>> {
    setBusy(true);
    setMsg(null);
    const res = await fn();
    setBusy(false);
    setMsg(res.ok ? (ok ? { tone: "ok", text: ok } : null) : { tone: "err", text: errorText(res) });
    return res;
  }
  return { busy, msg, setMsg, run };
}

export const staffLabel = (s: { name: string | null; email: string }) => s.name || s.email;
