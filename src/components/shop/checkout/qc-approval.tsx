"use client";

import { useState } from "react";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

interface Props {
  order: string;
  accessKey: string;
  approved: boolean;
  items: { title: string; variantName: string | null; qcPhotos: string[] }[];
}

/** Inspection photographs of the client's exact piece, with the approval that releases dispatch. */
export function QcApproval({ order, accessKey, approved: initiallyApproved, items }: Props) {
  const t = useTranslations("checkout");
  const [approved, setApproved] = useState(initiallyApproved);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  async function approve() {
    setBusy(true);
    setError(false);
    const res = await fetch(`/api/v1/orders/${encodeURIComponent(order)}/qc-approval`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: accessKey }) }).catch(() => null);
    setBusy(false);
    if (res?.ok) setApproved(true);
    else setError(true);
  }

  return (
    <section id="qc" className="mt-16 border-t border-line pt-10" data-testid="qc-approval">
      <h2 className="label-caps">{t("qcTitle")}</h2>
      <p className="mt-4 max-w-[60ch] text-[15px] leading-relaxed text-ink-60">{t("qcBody")}</p>
      {items.filter((i) => i.qcPhotos.length).map((i) => (
        <div key={i.title + i.variantName} className="mt-8">
          <p className="text-[14px]">{i.title}{i.variantName && <span className="text-ink-60"> · {i.variantName}</span>}</p>
          <ul className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
            {i.qcPhotos.map((src, n) => (
              <li key={src} className="relative aspect-[4/5] bg-ivory">
                <a href={src} target="_blank" rel="noopener">
                  <Image src={src} alt={t("qcPhotoAlt", { title: i.title, n: n + 1 })} fill sizes="(min-width: 768px) 25vw, 50vw" className="object-cover" />
                </a>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {approved ? (
        <p className="mt-8 text-[15px]" role="status" data-testid="qc-approved">{t("qcApproved")}</p>
      ) : (
        <div className="mt-8">
          <Button onClick={approve} disabled={busy} data-testid="qc-approve">{t("qcApprove")}</Button>
          <p className="mt-4 text-[13px] text-ink-60">{t("qcHelp")}</p>
          {error && <p className="mt-3 text-[13px] text-danger" role="alert">{t("qcError")}</p>}
        </div>
      )}
    </section>
  );
}
