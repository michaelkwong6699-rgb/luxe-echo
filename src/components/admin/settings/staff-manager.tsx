"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Panel, Pill, Table, inputCls, labelCls } from "@/components/admin/ui";
import { adminFetch } from "@/components/admin/fetch";

const ROLES = ["owner", "manager", "ops", "support", "warehouse", "content"] as const;
const ROLE_HINT: Record<string, string> = {
  owner: "Everything", manager: "All but staff and settings", ops: "Products and orders", support: "Orders (read), clients, tickets, appointments", warehouse: "QC photographs and shipping", content: "Content and media",
};

export interface StaffRow { id: string; email: string; name: string | null; role: string; active: boolean; lastLoginAt: string | null; enrolled: boolean }

export function StaffManager({ rows, me }: { rows: StaffRow[]; me: string }) {
  const router = useRouter();
  const [form, setForm] = useState({ email: "", name: "", role: "support" });
  const [secret, setSecret] = useState<{ email: string; password: string } | null>(null);
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function create() {
    setBusy(true);
    const res = await adminFetch<{ temporaryPassword: string }>("/api/v1/admin/settings/staff", "POST", form);
    setBusy(false);
    if (!res.ok) return setMsg({ tone: "err", text: res.error?.fields ? Object.values(res.error.fields).flat()[0]! : (res.error?.message ?? "Failed.") });
    setSecret({ email: form.email, password: res.data!.temporaryPassword });
    setForm({ email: "", name: "", role: "support" });
    setMsg(null);
    router.refresh();
  }

  async function update(row: StaffRow, body: Record<string, unknown>, confirmText?: string) {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(true);
    const res = await adminFetch<{ temporaryPassword: string | null }>(`/api/v1/admin/settings/staff/${row.id}`, "PATCH", body);
    setBusy(false);
    if (!res.ok) return setMsg({ tone: "err", text: res.error?.message ?? "Failed." });
    if (res.data?.temporaryPassword) setSecret({ email: row.email, password: res.data.temporaryPassword });
    setMsg({ tone: "ok", text: `${row.email} updated and signed out everywhere.` });
    router.refresh();
  }

  return (
    <div className="space-y-6">
      {secret && (
        <Panel title="Temporary password" className="border-ink">
          <p className="text-[14px]">Give this to {secret.email} in person or by phone, not by email. It is shown once. They set up their authenticator at first sign-in.</p>
          <p className="mt-3 font-mono text-[16px]" data-testid="temp-password">{secret.password}</p>
          <Button size="sm" variant="ghost" className="mt-3" onClick={() => setSecret(null)}>Done</Button>
        </Panel>
      )}
      <Panel title="Staff">
        <Table>
          <thead><tr><th>Person</th><th>Role</th><th>2FA</th><th>Last sign-in</th><th /></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} data-testid="staff-row" className={r.active ? "" : "opacity-50"}>
                <td>{r.name ?? "—"}<span className="block text-[12px] text-ink-60">{r.email}</span></td>
                <td>
                  <select aria-label={`Role of ${r.email}`} className={`${inputCls} h-9 w-36`} value={r.role} disabled={busy || r.id === me} onChange={(e) => update(r, { role: e.target.value }, `Change ${r.email} to ${e.target.value}?`)}>
                    {ROLES.map((x) => <option key={x} value={x}>{x}</option>)}
                  </select>
                </td>
                <td>{r.enrolled ? <Pill tone="success">On</Pill> : <Pill tone="warn">Not set up</Pill>}</td>
                <td className="text-ink-60">{r.lastLoginAt?.slice(0, 16).replace("T", " ") ?? "Never"}</td>
                <td className="space-x-3 whitespace-nowrap text-right text-[11px]">
                  {r.id !== me && (
                    <>
                      <Button variant="link" size="bare" className="text-[11px]" onClick={() => update(r, { resetTwoFactor: true }, `Reset ${r.email}'s authenticator? They set it up again at next sign-in.`)}>Reset 2FA</Button>
                      <Button variant="link" size="bare" className="text-[11px]" onClick={() => update(r, { resetPassword: true }, `Give ${r.email} a new temporary password?`)}>New password</Button>
                      <Button variant="link" size="bare" className="text-[11px]" onClick={() => update(r, { active: !r.active }, r.active ? `Deactivate ${r.email}?` : undefined)} data-testid="staff-toggle">{r.active ? "Deactivate" : "Reactivate"}</Button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </Table>
        {msg && <p role="status" className={`mt-4 text-[13px] ${msg.tone === "ok" ? "text-success" : "text-danger"}`} data-testid="staff-message">{msg.text}</p>}
      </Panel>
      <Panel title="Add a staff member">
        <div className="grid gap-4 md:grid-cols-3">
          <label><span className={labelCls}>Name</span><input className={inputCls} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} data-testid="staff-name" /></label>
          <label><span className={labelCls}>Email</span><input className={inputCls} type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} data-testid="staff-email" /></label>
          <label><span className={labelCls}>Role</span>
            <select className={inputCls} value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} data-testid="staff-role">{ROLES.map((x) => <option key={x} value={x}>{x}</option>)}</select>
          </label>
        </div>
        <p className="mt-2 text-[12px] text-ink-60">{ROLE_HINT[form.role]}</p>
        <Button size="sm" className="mt-4" disabled={busy || !form.email || !form.name} onClick={create} data-testid="staff-create">Create account</Button>
      </Panel>
    </div>
  );
}
