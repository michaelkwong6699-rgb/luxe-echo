"use client";

import { useState, type FormEvent } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/lib/i18n/navigation";
import { Button } from "@/components/ui/button";
import { AddressFields, type Country, type FieldErrors } from "../checkout/address-fields";

export function AddressBook({ countries, addresses }: { countries: Country[]; addresses: { id: string; isDefault: boolean; lines: string[] }[] }) {
  const t = useTranslations("account");
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});

  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const body = Object.fromEntries([...fd.entries()].map(([k, v]) => [k.replace(/^address\./, ""), String(v)]));
    const res = await fetch("/api/v1/account/addresses", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!res.ok) {
      const json = await res.json().catch(() => ({}));
      return setErrors(Object.fromEntries(Object.entries((json?.error?.fields ?? {}) as FieldErrors).map(([k, v]) => [`address.${k}`, v])));
    }
    setAdding(false);
    router.refresh();
  }

  async function remove(id: string) {
    await fetch(`/api/v1/account/addresses/${id}`, { method: "DELETE" });
    router.refresh();
  }

  return (
    <div className="mt-12">
      {addresses.length === 0 && <p className="text-ink-60">{t("noAddresses")}</p>}
      <ul className="grid gap-8 md:grid-cols-3">
        {addresses.map((a) => (
          <li key={a.id} className="border border-line p-6 text-[14px] leading-relaxed">
            {a.isDefault && <p className="label-caps mb-3 text-ink-60">{t("default")}</p>}
            {a.lines.map((l, i) => <span key={i} className="block">{l}</span>)}
            <button type="button" onClick={() => remove(a.id)} className="label-caps link-hair mt-5 text-ink-60">{t("delete")}</button>
          </li>
        ))}
      </ul>
      {adding ? (
        <form onSubmit={add} className="mt-12 max-w-[640px]" noValidate>
          <h2 className="label-caps mb-8">{t("addAddress")}</h2>
          <AddressFields prefix="address" countries={countries} errors={errors} />
          <Button type="submit" className="mt-10">{t("save")}</Button>
        </form>
      ) : (
        <Button variant="outline" className="mt-12" onClick={() => setAdding(true)}>{t("addAddress")}</Button>
      )}
    </div>
  );
}
