import Link from "next/link";
import { forbidden, notFound } from "next/navigation";
import type { OrderStatus } from "@prisma/client";
import { Dl, PageHeader, Panel, Pill, StatusPill, Table } from "@/components/admin/ui";
import { NotesPanel, PricePanel, QcPanel, RefundPanel, ReviewPanel, ShipPanel, StatusActions } from "@/components/admin/orders/order-actions";
import { formatMoney } from "@/lib/currency";
import { can, type Area } from "@/lib/rbac";
import { getOrderForAdmin, refundable, STAFF_MOVES } from "@/modules/orders/admin";
import { nextStatuses } from "@/modules/orders/state";
import { getProvider } from "@/modules/payments/router";
import { requireStaffPage } from "@/modules/staff/guard";

const MOVE_AREA: Partial<Record<OrderStatus, Area>> = { qc_pending: "qc", packed: "shipping", delivered: "shipping", cancelled: "orders" };

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaffPage();
  if (!(["orders.read", "qc", "shipping"] as const).some((a) => can(staff.role, a))) forbidden();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const r = await getOrderForAdmin(id);
  if (!r) notFound();
  const { order: o, timeline, shipped } = r;
  const may = (a: Area) => can(staff.role, a) || (a !== "orders" && a !== "orders.read" && can(staff.role, "orders"));
  const moves = nextStatuses(o.status).filter((s) => STAFF_MOVES.includes(s) && may(MOVE_AREA[s]!));
  const needsReason: Record<string, string> = {};
  if (moves.includes("cancelled")) needsReason.cancelled = "required to cancel";
  if (moves.includes("packed") && !o.qcApprovedAt) needsReason.packed = "required to pack before the client approves";
  const a = o.shippingAddress as Record<string, string | undefined>;
  const money = (v: { toString(): string }) => formatMoney(v.toString(), o.currency);

  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Order" title={o.number} actions={<Link href="/admin/orders" className="link-hair text-[13px]">All orders</Link>}>
        <span className="flex flex-wrap items-center gap-3">
          <StatusPill status={o.status} />
          <span>Payment {o.paymentStatus}</span>
          <span>Fulfilment {o.fulfillmentStatus}</span>
          <span>QC photos {o.qcPhotoStatus}</span>
          {o.reviewRequired && <Pill tone="danger" testId="review-pill">Needs review</Pill>}
        </span>
      </PageHeader>

      {o.reviewRequired && may("orders") && <ReviewPanel orderId={o.id} flags={o.riskFlags} />}

      <StatusActions orderId={o.id} moves={moves} needsReason={needsReason} />

      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          <Panel title="Pieces">
            <Table>
              <thead><tr><th>Piece</th><th>SKU</th><th className="text-right">Qty</th><th className="text-right">Shipped</th><th className="text-right">Total</th></tr></thead>
              <tbody>
                {o.items.map((i) => (
                  <tr key={i.id}>
                    <td>{i.variant?.product ? <Link className="link-hair" href={`/admin/products/${i.variant.product.id}`}>{i.title}</Link> : i.title}<span className="block text-[12px] text-ink-60">{i.variantName}</span></td>
                    <td className="tabular-nums">{i.sku}</td>
                    <td className="text-right">{i.quantity}</td>
                    <td className="text-right">{shipped.get(i.id) ?? 0}</td>
                    <td className="text-right tabular-nums">{money(i.lineTotal)}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
            <div className="mt-5 ml-auto max-w-xs">
              <Dl rows={[["Subtotal", money(o.subtotal)], ["Discount", `−${money(o.discountTotal)}`], ["Shipping", money(o.shippingTotal)], ["Tax", money(o.taxTotal)], ["Total", <strong key="t" data-testid="order-grand-total">{money(o.grandTotal)}</strong>]]} />
            </div>
          </Panel>

          {(["paid", "qc_pending", "qc_sent", "packed", "shipped", "delivered"] as OrderStatus[]).includes(o.status) && (
            <QcPanel
              orderId={o.id}
              status={o.qcApprovedAt ? `approved by client ${o.qcApprovedAt.toISOString().slice(0, 16).replace("T", " ")}` : o.qcPhotoStatus}
              editable={may("qc") && (o.status === "paid" || o.status === "qc_pending")}
              canSend={may("qc") && o.status === "qc_pending"}
              items={o.items.map((i) => ({ id: i.id, sku: i.sku, title: i.title, variantName: i.variantName, photos: i.qcPhotos }))}
            />
          )}

          {o.status === "packed" && may("shipping") && (
            // Keyed by what is left, so the form starts fresh after each shipment.
            <ShipPanel key={o.items.map((i) => shipped.get(i.id) ?? 0).join("-")} orderId={o.id} lines={o.items.map((i) => ({ id: i.id, sku: i.sku, title: i.title, remaining: i.quantity - (shipped.get(i.id) ?? 0) }))} />
          )}

          {o.shipments.length > 0 && (
            <Panel title="Shipments">
              <Table>
                <thead><tr><th>Carrier</th><th>Tracking</th><th>Pieces</th><th>Shipped</th><th>Delivered</th></tr></thead>
                <tbody>
                  {o.shipments.map((s) => {
                    const list = s.items as { orderItemId: string; quantity: number }[] | null;
                    return (
                      <tr key={s.id} data-testid="shipment-row">
                        <td>{s.carrier}</td><td className="tabular-nums">{s.tracking}</td>
                        <td>{list ? list.map((l) => `${o.items.find((i) => i.id === l.orderItemId)?.sku ?? "?"} × ${l.quantity}`).join(", ") : "All"}</td>
                        <td>{s.shippedAt?.toISOString().slice(0, 10) ?? "—"}</td><td>{s.deliveredAt?.toISOString().slice(0, 10) ?? "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            </Panel>
          )}

          {may("orders") && ["pending", "awaiting_payment"].includes(o.status) && (
            <PricePanel orderId={o.id} discountTotal={o.discountTotal.toFixed(2)} shippingTotal={o.shippingTotal.toFixed(2)} currency={o.currency} />
          )}

          {may("orders") && (
            <RefundPanel orderId={o.id} payments={o.payments.map((p) => ({ id: p.id, provider: p.provider, currency: p.currency, refundable: refundable(p), manual: !getProvider(p.provider)?.refund }))} />
          )}

          <Panel title="Timeline">
            <ol className="space-y-3 text-[13px]" data-testid="order-timeline">
              {timeline.map((t) => (
                <li key={t.id} className="grid grid-cols-[150px_1fr] gap-4">
                  <span className="tabular-nums text-ink-60">{t.createdAt.toISOString().slice(0, 16).replace("T", " ")}</span>
                  <span>
                    <span className="font-medium">{t.action.replace(/^order\./, "").replace(/_/g, " ")}</span>
                    <span className="text-ink-60"> · {t.actor ? (t.actor.name ?? t.actor.email) : "system or client"}</span>
                    {t.diff && <code className="mt-1 block truncate text-[11px] text-ink-60">{JSON.stringify(t.diff)}</code>}
                  </span>
                </li>
              ))}
            </ol>
          </Panel>
        </div>

        <aside className="space-y-6">
          <Panel title="Client">
            <Dl rows={[
              ["Email", o.email],
              ["Account", o.customer ? (can(staff.role, "customers") ? <Link key="c" className="link-hair" href={`/admin/customers/${o.customer.id}`}>{[o.customer.firstName, o.customer.lastName].filter(Boolean).join(" ") || "View"}</Link> : "Yes") : "Guest"],
              ["Ship to", [a.firstName, a.lastName].filter(Boolean).join(" ")],
              ["Address", [a.line1, a.line2, `${a.postalCode ?? ""} ${a.city ?? ""}`, a.region, a.country].filter(Boolean).join(", ")],
              ["Phone", a.phone],
              ["Gift wrap", o.giftWrap ? "Yes" : "No"],
              ["Gift message", o.giftMessage],
            ]} />
          </Panel>
          <Panel title="Payments">
            <ul className="space-y-3 text-[13px]">
              {o.payments.map((p) => (
                <li key={p.id} data-testid="payment-row">
                  <span className="font-medium">{p.provider}</span> · {p.status} · {formatMoney(p.amount.toString(), p.currency)}
                  {Number(p.refundedAmount) > 0 && <span className="text-danger"> · refunded {formatMoney(p.refundedAmount.toString(), p.currency)}</span>}
                  {p.failureCode && <span className="block text-ink-60">{p.failureCode}</span>}
                  <span className="block truncate text-[11px] text-ink-60">{p.providerRef}</span>
                </li>
              ))}
              {!o.payments.length && <li className="text-ink-60">No payment attempts.</li>}
            </ul>
          </Panel>
          {may("orders") && (
            <Panel title="Risk">
              <Dl rows={[["Score", String(o.riskScore)], ["Flags", o.riskFlags.join(", ") || "None"], ["IP", o.ipAddress], ["Placed", o.createdAt.toISOString().slice(0, 16).replace("T", " ")]]} />
            </Panel>
          )}
          <NotesPanel orderId={o.id} initial={o.notes ?? ""} editable={may("orders")} />
        </aside>
      </div>
    </div>
  );
}
