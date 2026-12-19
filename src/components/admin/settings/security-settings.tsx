"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Panel, inputCls, labelCls } from "@/components/admin/ui";
import { adminFetch } from "@/components/admin/fetch";

/** The admin IP allowlist: one address or IPv4 range per line. Empty allows every network. */
export function SecuritySettings({ initial, yourIp }: { initial: string[]; yourIp: string | null }) {
  const [text, setText] = useState(initial.join("\n"));
  const [saved, setSaved] = useState(initial.join("\n"));
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    const ipAllowlist = text.split(/[\n,]/).map((l) => l.trim()).filter(Boolean);
    setBusy(true);
    const res = await adminFetch<{ ipAllowlist: string[] }>("/api/v1/admin/settings/security", "PUT", { ipAllowlist });
    setBusy(false);
    if (!res.ok) return setMsg({ tone: "err", text: res.error?.message ?? "Save failed." });
    const t = res.data!.ipAllowlist.join("\n");
    setText(t);
    setSaved(t);
    setMsg({ tone: "ok", text: ipAllowlist.length ? "Saved. Only these networks can open the admin." : "Saved. The admin is open to every network (2FA still required)." });
  }

  return (
    <Panel title="Admin access">
      <dl className="mb-6 grid grid-cols-[200px_1fr] gap-y-2 text-[14px]">
        <dt className="text-ink-60">Two-factor sign-in</dt><dd>Required for every staff account</dd>
        <dt className="text-ink-60">Idle sign-out</dt><dd>After 15 minutes, and at most 12 hours per session</dd>
        <dt className="text-ink-60">Your address</dt><dd className="tabular-nums" data-testid="your-ip">{yourIp ?? "unknown"}</dd>
      </dl>
      <label className="block max-w-lg">
        <span className={labelCls}>IP allowlist: one address or IPv4 range (CIDR) per line. Leave empty to allow all.</span>
        <textarea className={`${inputCls} h-auto py-2 font-mono text-[13px]`} rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder={"203.0.113.10\n198.51.100.0/24"} data-testid="ip-allowlist" />
      </label>
      <div className="mt-4 flex items-center gap-4">
        <Button size="sm" disabled={busy || text === saved} onClick={save} data-testid="security-save">Save allowlist</Button>
        {msg && <p role="status" data-testid="security-message" className={msg.tone === "ok" ? "text-[13px] text-success" : "text-[13px] text-danger"}>{msg.text}</p>}
      </div>
    </Panel>
  );
}
