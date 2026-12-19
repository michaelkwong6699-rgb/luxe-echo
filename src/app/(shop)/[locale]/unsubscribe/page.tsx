import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { UnsubscribeButton } from "@/components/shop/care/unsubscribe-button";
import { readUnsubscribeToken } from "@/lib/security/sign";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { robots: { index: false } };

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ t?: string; r?: string }> };

/** Confirmation page for the unsubscribe link. Unsubscribing happens on the button (POST), never on GET. */
export default async function UnsubscribePage({ params, searchParams }: Props) {
  const { locale } = await params;
  const { t: token, r } = await searchParams;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "care.unsubscribe" });
  const email = readUnsubscribeToken(token ?? null);
  return (
    <div className="container-luxe pb-24 pt-16 md:pb-36 md:pt-24">
      <div className="max-w-[560px]">
        <h1 className="display text-[48px] font-light md:text-[64px]">{t("title")}</h1>
        {email ? (
          <>
            <p className="mt-8 text-[16px] leading-relaxed text-ink-60">{t("body")}</p>
            <p className="mt-4 text-[15px]">{email}</p>
            <UnsubscribeButton token={token!} recipient={r ?? null} />
          </>
        ) : <p role="alert" className="mt-8 text-[16px] text-ink-60">{t("invalid")}</p>}
      </div>
    </div>
  );
}
