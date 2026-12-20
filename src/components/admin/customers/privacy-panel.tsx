"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { adminFetch } from "@/components/admin/fetch";
import { inputCls, labelCls } from "@/components/admin/ui";
import { Notice, useRunner } from "@/components/admin/crm/shared";

/** Access and erasure requests that arrive by email (GDPR/CCPA). Owners and managers only. */
export function PrivacyPanel({ id, email, erased }: { id: string; email: string; erased: boolean }) {
  const router = useRouter();
  const { busy, msg, run } = useRunner();
  const [confirm, setConfirm] = useState("");
  async function erase() {
    const res = await run(() => adminFetch(`/api/v1/admin/customers/${id}/privacy`, "POST", { confirm }), "Client erased. Orders and invoices are kept for accounting.");
    if (res.ok) {
      setConfirm("");
      router.refresh();
    }
  }
  return (
    <div className="space-y-5 text-[13px]">
      <a href={`/api/v1/admin/customers/${id}/privacy`} className="link-hair" data-testid="privacy-export">Download the client&apos;s data (JSON)</a>
      {erased ? (
        <p className="text-ink-60">This client has been erased.</p>
      ) : (
        <div className="space-y-3 border-t border-line pt-4">
          <p className="text-ink-60">Erasing removes personal details, addresses, Client Care conversations, appointments and leads. Orders and invoices are kept, as tax law requires. This cannot be undone.</p>
          <label className={labelCls}>
            Type {email} to confirm
            <input className={inputCls} value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" data-testid="privacy-confirm" />
          </label>
          <button type="button" className="border border-danger px-4 py-2 text-danger disabled:opacity-40" disabled={busy || confirm.trim().toLowerCase() !== email.toLowerCase()} onClick={erase} data-testid="privacy-erase">
            Erase client
          </button>
        </div>
      )}
      <Notice msg={msg} testId="privacy-msg" />
    </div>
  );
}
