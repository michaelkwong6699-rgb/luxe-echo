"use client";

import { useState, type ReactNode } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Panel, inputCls, labelCls } from "@/components/admin/ui";
import { adminFetch } from "@/components/admin/fetch";

type Msg = { tone: "ok" | "err"; text: string } | null;

function useAction(orderId: string) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(null);
  async function run(body: Record<string, unknown>, okText: string) {
    setBusy(true);
    setMsg(null);
    const res = await adminFetch<Record<string, unknown>>(`/api/v1/admin/orders/${orderId}/actions`, "POST", body);
    setBusy(false);
    if (!res.ok) {
      const fields = res.error?.fields ? Object.values(res.error.fields).flat()[0] : null;
      setMsg({ tone: "err", text: fields ?? res.error?.message ?? "Failed." });
      return false;
    }
    setMsg({ tone: "ok", text: okText });
    router.refresh();
    return true;
  }
  return { busy, msg, run, setMsg };
}

function Note({ msg, testId }: { msg: Msg; testId?: string }) {
  if (!msg) return null;
  return <p role="status" data-testid={testId} className={msg.tone === "ok" ? "text-[13px] text-success" : "text-[13px] text-danger"}>{msg.text}</p>;
}

const MOVE_LABEL: Record<string, string> = { qc_pending: "Start QC", packed: "Mark packed", delivered: "Mark delivered", cancelled: "Cancel order" };

/** Status moves allowed from here (the server checks the state machine and the role again). */
export function StatusActions({ orderId, moves, needsReason }: { orderId: string; moves: string[]; needsReason: Record<string, string> }) {
  const { busy, msg, run } = useAction(orderId);
  const [reason, setReason] = useState("");
  if (!moves.length) return null;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-3">
        {moves.map((to) => (
          <Button key={to} size="sm" variant={to === "cancelled" ? "outline" : "primary"} disabled={busy} data-testid={`move-${to}`}
            onClick={() => (to !== "cancelled" || window.confirm("Cancel this order? Reserved stock is released.")) && run({ action: "transition", to, reason: reason || undefined }, "Status updated.")}>
            {MOVE_LABEL[to] ?? to}
          </Button>
        ))}
      </div>
      {Object.keys(needsReason).length > 0 && (
        <label className="block max-w-md">
          <span className={labelCls}>Reason ({Object.values(needsReason).join("; ")})</span>
          <input className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} data-testid="move-reason" />
        </label>
      )}
      <Note msg={msg} testId="status-message" />
    </div>
  );
}

export function ReviewPanel({ orderId, flags }: { orderId: string; flags: string[] }) {
  const { busy, msg, run } = useAction(orderId);
  const [note, setNote] = useState("");
  return (
    <Panel title="Held for review" className="border-danger/40">
      <p className="text-[14px]">Flags: {flags.join(", ") || "none"}. Check the payment in the PSP dashboard before fulfilling.</p>
      <div className="mt-4 flex flex-wrap items-end gap-3">
        <label className="w-80"><span className={labelCls}>What you checked</span><input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} data-testid="review-note" /></label>
        <Button size="sm" disabled={busy || note.trim().length < 3} onClick={() => run({ action: "clear_review", note }, "Review cleared.")} data-testid="review-clear">Clear review</Button>
      </div>
      <div className="mt-3"><Note msg={msg} /></div>
    </Panel>
  );
}

export function NotesPanel({ orderId, initial, editable }: { orderId: string; initial: string; editable: boolean }) {
  const { busy, msg, run } = useAction(orderId);
  const [notes, setNotes] = useState(initial);
  return (
    <Panel title="Internal notes">
      <textarea aria-label="Internal notes" className={`${inputCls} h-auto py-2`} rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} readOnly={!editable} />
      {editable && <div className="mt-3 flex items-center gap-4"><Button size="sm" variant="outline" disabled={busy || notes === initial} onClick={() => run({ action: "notes", notes }, "Notes saved.")}>Save notes</Button><Note msg={msg} /></div>}
    </Panel>
  );
}

export interface QcItem { id: string; sku: string; title: string; variantName: string | null; photos: string[] }

/** Upload inspection photographs per piece, then send them to the client for approval. */
export function QcPanel({ orderId, items, editable, canSend, status }: { orderId: string; items: QcItem[]; editable: boolean; canSend: boolean; status: string }) {
  const router = useRouter();
  const { busy, msg, run, setMsg } = useAction(orderId);
  const [uploading, setUploading] = useState(false);

  async function upload(itemId: string, files: FileList | null) {
    if (!files?.length) return;
    const fd = new FormData();
    fd.set("orderItemId", itemId);
    for (const f of Array.from(files)) fd.append("files", f);
    setUploading(true);
    const res = await adminFetch(`/api/v1/admin/orders/${orderId}/qc-photos`, "POST", fd);
    setUploading(false);
    if (!res.ok) return setMsg({ tone: "err", text: res.error?.message ?? "Upload failed." });
    router.refresh();
  }
  async function remove(itemId: string, url: string) {
    const res = await adminFetch(`/api/v1/admin/orders/${orderId}/qc-photos`, "DELETE", { orderItemId: itemId, url });
    if (!res.ok) return setMsg({ tone: "err", text: res.error?.message ?? "Remove failed." });
    router.refresh();
  }

  return (
    <Panel title={`QC photographs · ${status}`}>
      <div className="space-y-6">
        {items.map((i) => (
          <div key={i.id} data-testid="qc-item">
            <p className="text-[14px]">{i.title} <span className="text-ink-60">{i.variantName} · {i.sku}</span></p>
            <ul className="mt-3 flex flex-wrap gap-3">
              {i.photos.map((p) => (
                <li key={p} className="relative">
                  <Image src={p} alt={`QC photograph of ${i.sku}`} width={96} height={120} className="h-[120px] w-24 object-cover" />
                  {editable && <button type="button" className="absolute right-1 top-1 bg-paper px-1 text-[11px]" aria-label="Remove photograph" onClick={() => remove(i.id, p)}>×</button>}
                </li>
              ))}
              {!i.photos.length && <li className="text-[13px] text-ink-60">No photographs yet.</li>}
            </ul>
            {editable && (
              <label className="mt-3 block text-[13px]">
                <span className="sr-only">Upload photographs for {i.sku}</span>
                <input type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={uploading} onChange={(e) => upload(i.id, e.target.files)} data-testid="qc-upload" />
              </label>
            )}
          </div>
        ))}
      </div>
      {canSend && (
        <div className="mt-6 flex items-center gap-4 border-t border-line pt-5">
          <Button size="sm" disabled={busy || items.some((i) => !i.photos.length)} onClick={() => run({ action: "send_qc" }, "Photographs sent to the client.")} data-testid="qc-send">Send to client for approval</Button>
          <span className="text-[12px] text-ink-60">Every piece needs at least one photograph.</span>
        </div>
      )}
      <div className="mt-3"><Note msg={msg} testId="qc-message" /></div>
    </Panel>
  );
}

export interface ShipLine { id: string; sku: string; title: string; remaining: number }

/** Ship everything that is left, or choose pieces for a split shipment. */
export function ShipPanel({ orderId, lines }: { orderId: string; lines: ShipLine[] }) {
  const { busy, msg, run } = useAction(orderId);
  const [carrier, setCarrier] = useState("DHL Express");
  const [tracking, setTracking] = useState("");
  const [split, setSplit] = useState(false);
  const [qty, setQty] = useState<Record<string, number>>(Object.fromEntries(lines.map((l) => [l.id, l.remaining])));
  const open = lines.filter((l) => l.remaining > 0);
  if (!open.length) return null;
  return (
    <Panel title="Ship">
      <div className="grid gap-4 md:grid-cols-2">
        <label><span className={labelCls}>Carrier</span><input className={inputCls} value={carrier} onChange={(e) => setCarrier(e.target.value)} data-testid="ship-carrier" /></label>
        <label><span className={labelCls}>Tracking number</span><input className={inputCls} value={tracking} onChange={(e) => setTracking(e.target.value)} data-testid="ship-tracking" /></label>
      </div>
      {open.length > 1 || open.some((l) => l.remaining > 1) ? (
        <label className="mt-4 flex items-center gap-2 text-[13px]"><input type="checkbox" checked={split} onChange={(e) => setSplit(e.target.checked)} data-testid="ship-split" /> Ship only some pieces now</label>
      ) : null}
      {split && (
        <table className="mt-3 text-[13px]">
          <tbody>
            {open.map((l) => (
              <tr key={l.id}>
                <td className="py-1 pr-4">{l.title} <span className="text-ink-60">{l.sku}</span></td>
                <td><input aria-label={`Quantity of ${l.sku}`} type="number" min={0} max={l.remaining} className={`${inputCls} h-8 w-20`} value={qty[l.id] ?? 0} onChange={(e) => setQty({ ...qty, [l.id]: Number(e.target.value) })} data-testid="ship-qty" /></td>
                <td className="pl-2 text-ink-60">of {l.remaining}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div className="mt-5 flex items-center gap-4">
        <Button size="sm" disabled={busy || tracking.trim().length < 4} data-testid="ship-submit"
          onClick={() => run({ action: "ship", carrier, tracking, ...(split && { items: open.map((l) => ({ orderItemId: l.id, quantity: qty[l.id] ?? 0 })).filter((x) => x.quantity > 0) }) }, "Shipment recorded and the client notified.")}>
          {split ? "Ship selected pieces" : "Ship order"}
        </Button>
        <Note msg={msg} testId="ship-message" />
      </div>
    </Panel>
  );
}

export interface RefundPayment { id: string; provider: string; currency: string; refundable: string; manual: boolean }

export function RefundPanel({ orderId, payments }: { orderId: string; payments: RefundPayment[] }) {
  const { busy, msg, run } = useAction(orderId);
  const open = payments.filter((p) => Number(p.refundable) > 0);
  const [paymentId, setPaymentId] = useState(open[0]?.id ?? "");
  const p = open.find((x) => x.id === paymentId);
  const [amount, setAmount] = useState(open[0]?.refundable ?? "");
  const [reason, setReason] = useState("");
  const [restock, setRestock] = useState(false);
  const [manual, setManual] = useState(false);
  if (!open.length) return null;
  return (
    <Panel title="Refund">
      <div className="grid gap-4 md:grid-cols-3">
        <label><span className={labelCls}>Payment</span>
          <select className={inputCls} value={paymentId} onChange={(e) => { setPaymentId(e.target.value); setAmount(open.find((x) => x.id === e.target.value)?.refundable ?? ""); }}>
            {open.map((x) => <option key={x.id} value={x.id}>{x.provider} · up to {x.refundable} {x.currency}</option>)}
          </select>
        </label>
        <label><span className={labelCls}>Amount ({p?.currency})</span><input className={inputCls} value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="decimal" data-testid="refund-amount" /></label>
        <label><span className={labelCls}>Reason</span><input className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} data-testid="refund-reason" /></label>
      </div>
      <label className="mt-4 flex items-center gap-2 text-[13px]"><input type="checkbox" checked={restock} onChange={(e) => setRestock(e.target.checked)} /> Put the pieces back in stock</label>
      {p?.manual && (
        <label className="mt-2 flex items-center gap-2 text-[13px]"><input type="checkbox" checked={manual} onChange={(e) => setManual(e.target.checked)} data-testid="refund-manual" /> I have refunded this in the {p.provider} dashboard; record it here.</label>
      )}
      <div className="mt-5 flex items-center gap-4">
        <Button size="sm" variant="outline" disabled={busy || !p || reason.trim().length < 3 || (p.manual && !manual)} data-testid="refund-submit"
          onClick={() => window.confirm(`Refund ${amount} ${p?.currency} through ${p?.provider}? This cannot be undone.`) && run({ action: "refund", paymentId, amount, reason, restock, manualConfirmed: manual }, "Refund recorded.")}>
          Refund
        </Button>
        <Note msg={msg} testId="refund-message" />
      </div>
    </Panel>
  );
}

export function PricePanel({ orderId, discountTotal, shippingTotal, currency }: { orderId: string; discountTotal: string; shippingTotal: string; currency: string }) {
  const { busy, msg, run } = useAction(orderId);
  const [d, setD] = useState(discountTotal);
  const [s, setS] = useState(shippingTotal);
  const [reason, setReason] = useState("");
  return (
    <Panel title="Change price before payment">
      <p className="mb-4 text-[13px] text-ink-60">Open payment links are closed; the client pays the new total from their order page.</p>
      <div className="grid gap-4 md:grid-cols-3">
        <label><span className={labelCls}>Discount ({currency})</span><input className={inputCls} value={d} onChange={(e) => setD(e.target.value)} data-testid="price-discount" /></label>
        <label><span className={labelCls}>Shipping ({currency})</span><input className={inputCls} value={s} onChange={(e) => setS(e.target.value)} /></label>
        <label><span className={labelCls}>Reason</span><input className={inputCls} value={reason} onChange={(e) => setReason(e.target.value)} data-testid="price-reason" /></label>
      </div>
      <div className="mt-5 flex items-center gap-4">
        <Button size="sm" variant="outline" disabled={busy || reason.trim().length < 3} onClick={() => run({ action: "price", discountTotal: d, shippingTotal: s, reason }, "Price updated.")} data-testid="price-submit">Update price</Button>
        <Note msg={msg} testId="price-message" />
      </div>
    </Panel>
  );
}

export function Section({ children }: { children: ReactNode }) {
  return <div className="space-y-6">{children}</div>;
}
