"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Panel, Pill, inputCls, labelCls } from "@/components/admin/ui";
import { adminFetch } from "@/components/admin/fetch";

type Id = "stripe" | "paypal" | "mollie" | "infini";
const IDS: Id[] = ["stripe", "paypal", "mollie", "infini"];
const NAME: Record<Id, string> = { stripe: "Stripe", paypal: "PayPal", mollie: "Mollie", infini: "Infini" };
interface Settings { enabled: Record<Id, boolean>; order: Record<string, Id[]> }
interface View { source: "admin" | "environment"; settings: Settings; testMode: boolean; providers: { id: Id; configured: boolean; refunds: boolean }[] }

const regionLabel = (k: string) => (k === "*" ? "Everywhere else" : k === "EU" ? "European Union" : k);
const sortRegions = (keys: string[]) => [...keys].sort((a, b) => (a === "*" ? 1 : b === "*" ? -1 : a === "EU" ? -1 : b === "EU" ? 1 : a.localeCompare(b)));

/**
 * Switch each provider on or off and set, per region, which providers checkout shows and in what order
 * (the first is preselected). A region with its own list overrides "European Union" and "Everywhere else".
 */
export function PaymentSettings({ initial }: { initial: View }) {
  const router = useRouter();
  const [view, setView] = useState(initial);
  const [s, setS] = useState<Settings>(initial.settings);
  const [newRegion, setNewRegion] = useState("");
  const [msg, setMsg] = useState<{ tone: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(s) !== JSON.stringify(view.settings);

  const setList = (region: string, list: Id[]) => setS({ ...s, order: { ...s.order, [region]: list } });
  const move = (region: string, i: number, d: -1 | 1) => {
    const l = [...(s.order[region] ?? [])];
    const j = i + d;
    if (j < 0 || j >= l.length) return;
    [l[i], l[j]] = [l[j]!, l[i]!];
    setList(region, l);
  };

  async function save(method: "PUT" | "DELETE") {
    if (method === "DELETE" && !window.confirm("Forget the settings saved here and use the environment defaults?")) return;
    setBusy(true);
    const res = await adminFetch<View>("/api/v1/admin/settings/payments", method, method === "PUT" ? s : undefined);
    setBusy(false);
    if (!res.ok) return setMsg({ tone: "err", text: res.error?.fields ? Object.entries(res.error.fields).map(([k, v]) => `${k}: ${v[0]}`).join("; ") : (res.error?.message ?? "Save failed.") });
    setView(res.data!);
    setS(res.data!.settings);
    setMsg({ tone: "ok", text: method === "PUT" ? "Saved. Checkout uses the new settings within 10 seconds." : "Now using the environment defaults." });
    router.refresh();
  }

  return (
    <Panel title="Payments" actions={<Pill tone={view.source === "admin" ? "info" : "neutral"} testId="payments-source">{view.source === "admin" ? "Saved here" : "From environment"}</Pill>}>
      {view.testMode && <p className="mb-5 border border-warn/40 p-3 text-[13px] text-warn" role="alert">PAYMENTS_TEST_MODE is on: the local test provider is active. It must be off on staging and production.</p>}
      <table className="w-full text-[14px]" data-testid="providers-table">
        <thead><tr className="text-left text-[11px] uppercase tracking-[0.08em] text-ink-60"><th className="pb-2">Provider</th><th className="pb-2">On</th><th className="pb-2">Credentials</th><th className="pb-2">Refunds</th></tr></thead>
        <tbody>
          {view.providers.map((p) => (
            <tr key={p.id} className="border-t border-line">
              <td className="py-3">{NAME[p.id]}</td>
              <td><input type="checkbox" aria-label={`${NAME[p.id]} on`} checked={s.enabled[p.id]} onChange={(e) => setS({ ...s, enabled: { ...s.enabled, [p.id]: e.target.checked } })} data-testid={`enabled-${p.id}`} /></td>
              <td>{p.configured ? <Pill tone="success">Set</Pill> : <Pill tone="warn">Missing</Pill>}</td>
              <td className="text-[13px] text-ink-60">{p.refunds ? "From the admin" : "In its dashboard, recorded here"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-3 text-[12px] text-ink-60">Keys are set as environment variables on the server, never here. A provider without credentials is skipped even when on.</p>

      <h3 className="label-caps mt-10">Order at checkout</h3>
      <p className="mt-2 text-[13px] text-ink-60">The first provider is preselected. Untick a provider to hide it in that region. A country listed here overrides the EU list and the default.</p>
      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        {sortRegions(Object.keys(s.order)).map((region) => {
          const list = s.order[region] ?? [];
          return (
            <div key={region} className="border border-line p-4" data-testid={`region-${region === "*" ? "default" : region}`}>
              <div className="flex items-center justify-between">
                <p className="text-[14px]">{regionLabel(region)} {region !== "*" && region !== "EU" && <span className="text-ink-60">({region})</span>}</p>
                {region !== "*" && <Button type="button" variant="ghost" size="bare" className="text-[11px]" onClick={() => { const { [region]: _r, ...rest } = s.order; setS({ ...s, order: rest }); }}>Remove</Button>}
              </div>
              <ol className="mt-3 space-y-2">
                {list.map((id, i) => (
                  <li key={id} className="flex items-center gap-3 text-[14px]">
                    <span className="w-5 text-right tabular-nums text-ink-60">{i + 1}</span>
                    <span className={s.enabled[id] ? "" : "text-ink-30 line-through"}>{NAME[id]}</span>
                    <span className="ml-auto flex gap-1">
                      <Button type="button" variant="ghost" size="bare" className="px-1" aria-label={`Move ${NAME[id]} up in ${regionLabel(region)}`} disabled={i === 0} onClick={() => move(region, i, -1)} data-testid="order-up">↑</Button>
                      <Button type="button" variant="ghost" size="bare" className="px-1" aria-label={`Move ${NAME[id]} down in ${regionLabel(region)}`} disabled={i === list.length - 1} onClick={() => move(region, i, 1)}>↓</Button>
                      <Button type="button" variant="ghost" size="bare" className="px-1 text-[11px]" aria-label={`Hide ${NAME[id]} in ${regionLabel(region)}`} onClick={() => setList(region, list.filter((x) => x !== id))}>Hide</Button>
                    </span>
                  </li>
                ))}
              </ol>
              {IDS.filter((id) => !list.includes(id)).length > 0 && (
                <p className="mt-3 flex flex-wrap gap-3 text-[12px] text-ink-60">
                  Add: {IDS.filter((id) => !list.includes(id)).map((id) => <button key={id} type="button" className="link-hair" onClick={() => setList(region, [...list, id])}>{NAME[id]}</button>)}
                </p>
              )}
              {!list.length && <p className="mt-2 text-[12px] text-danger">No provider: clients here cannot pay.</p>}
            </div>
          );
        })}
      </div>
      <div className="mt-5 flex items-end gap-3">
        <label><span className={labelCls}>Add a country (ISO code)</span><input className={`${inputCls} w-28 uppercase`} maxLength={2} value={newRegion} onChange={(e) => setNewRegion(e.target.value.toUpperCase())} data-testid="region-new" /></label>
        <Button type="button" size="sm" variant="outline" disabled={!/^[A-Z]{2}$/.test(newRegion) || newRegion in s.order} onClick={() => { setList(newRegion, [...(s.order["*"] ?? [])]); setNewRegion(""); }} data-testid="region-add">Add country</Button>
      </div>

      <div className="mt-8 flex flex-wrap items-center gap-4 border-t border-line pt-5">
        <Button size="sm" disabled={busy || !dirty} onClick={() => save("PUT")} data-testid="payments-save">Save payment settings</Button>
        {view.source === "admin" && <Button size="sm" variant="ghost" disabled={busy} onClick={() => save("DELETE")}>Use environment defaults</Button>}
        {msg && <p role="status" data-testid="payments-message" className={msg.tone === "ok" ? "text-[13px] text-success" : "text-[13px] text-danger"}>{msg.text}</p>}
      </div>
    </Panel>
  );
}
