"use client";

import { useRef } from "react";
import { useTranslations } from "next-intl";
import { SIZE_GUIDE, type SizedCategory } from "@/modules/catalog/size-guide";

export function SizeGuide({ category }: { category: SizedCategory }) {
  const t = useTranslations("product");
  const ref = useRef<HTMLDialogElement>(null);
  const guide = SIZE_GUIDE[category];
  return (
    <>
      <button type="button" className="label-caps link-hair text-ink-60" onClick={() => ref.current?.showModal()}>
        {t("sizeGuide")}
      </button>
      <dialog
        ref={ref}
        aria-labelledby="size-guide-title"
        className="m-auto w-[min(720px,92vw)] bg-paper p-0 text-ink backdrop:bg-night/40"
        onClick={(e) => e.target === ref.current && ref.current?.close()}
      >
        <div className="flex items-center justify-between border-b border-line px-8 py-6">
          <h2 id="size-guide-title" className="display text-[32px]">{t("sizeGuide")}</h2>
          <button type="button" className="label-caps" onClick={() => ref.current?.close()}>{t("close")}</button>
        </div>
        <div className="overflow-x-auto px-8 py-6">
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="border-b border-line">
                {guide.columns.map((c) => (
                  <th key={c} scope="col" className="label-caps py-3 pr-6 font-medium text-ink-60">{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {guide.rows.map((r) => (
                <tr key={r[0]} className="border-b border-line">
                  {r.map((cell, i) =>
                    i === 0 ? <th key={i} scope="row" className="py-3 pr-6 font-medium">{cell}</th> : <td key={i} className="tabular py-3 pr-6">{cell}</td>,
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-6 text-[13px] text-ink-60">{t("sizeHint")}</p>
        </div>
      </dialog>
    </>
  );
}
