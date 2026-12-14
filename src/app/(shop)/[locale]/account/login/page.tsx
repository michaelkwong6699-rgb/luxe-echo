import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { redirect } from "@/lib/i18n/navigation";
import { currentCustomer } from "@/modules/auth/session";
import { SignInPanel } from "@/components/shop/account/sign-in-panel";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "account" });
  return { title: t("signInTitle"), robots: { index: false } };
}

type Props = { params: Promise<{ locale: string }>; searchParams: Promise<{ next?: string; error?: string }> };

export default async function LoginPage({ params, searchParams }: Props) {
  const { locale } = await params;
  const { next, error } = await searchParams;
  setRequestLocale(locale);
  const safeNext = next?.startsWith("/") && !next.startsWith("//") ? next : "/account";
  if (await currentCustomer()) return redirect({ href: safeNext, locale });
  const t = await getTranslations({ locale, namespace: "account" });
  return (
    <div className="mx-auto max-w-[480px]">
      <h1 className="display text-[56px] font-light">{t("signInTitle")}</h1>
      {error && <p role="alert" className="mt-6 text-[14px] text-danger">{t("linkError")}</p>}
      <SignInPanel next={safeNext} />
    </div>
  );
}
