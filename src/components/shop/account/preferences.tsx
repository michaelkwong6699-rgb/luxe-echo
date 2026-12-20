"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/lib/i18n/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function Preferences({ acceptsMarketing }: { acceptsMarketing: boolean }) {
  const t = useTranslations("account");
  const router = useRouter();
  const [marketing, setMarketing] = useState(acceptsMarketing);
  const [saved, setSaved] = useState(false);
  const [confirm, setConfirm] = useState("");

  async function toggle(v: boolean) {
    setMarketing(v);
    setSaved(false);
    const res = await fetch("/api/v1/account", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acceptsMarketing: v }) });
    setSaved(res.ok);
  }

  async function remove() {
    const res = await fetch("/api/v1/account", { method: "DELETE" });
    if (res.ok) {
      router.push("/");
      router.refresh();
    }
  }

  return (
    <div className="mt-12 max-w-[640px] space-y-16">
      <section>
        <label className="flex cursor-pointer items-start gap-4">
          <input type="checkbox" checked={marketing} onChange={(e) => toggle(e.target.checked)} className="mt-1 size-4 accent-[var(--ink)]" />
          <span><span className="label-caps block">{t("marketingPref")}</span><span className="mt-2 block text-[14px] text-ink-60">{t("marketingPrefBody")}</span></span>
        </label>
        {saved && <p role="status" className="mt-3 text-[13px] text-ink-60">{t("saved")}</p>}
      </section>
      <section className="border-t border-line pt-10">
        <h2 className="display text-[28px]">{t("exportTitle")}</h2>
        <p className="mt-3 text-[14px] text-ink-60">{t("exportBody")}</p>
        <a href="/api/v1/account/export" download className="label-caps link-hair mt-6 inline-block" data-testid="export-data">{t("exportButton")}</a>
      </section>
      <section className="border-t border-line pt-10">
        <h2 className="display text-[28px]">{t("deleteTitle")}</h2>
        <p className="mt-3 text-[14px] text-ink-60">{t("deleteBody")}</p>
        <label htmlFor="delete-confirm" className="label-caps mt-8 block text-ink-60">{t("deleteConfirm")}</label>
        <Input id="delete-confirm" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" className="max-w-[240px]" />
        <Button variant="outline" className="mt-6" disabled={confirm !== "DELETE"} onClick={remove}>{t("deleteButton")}</Button>
      </section>
    </div>
  );
}
