import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { InstantSearch } from "@/components/shop/search/instant-search";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "search" });
  return { title: t("title"), robots: { index: false, follow: true } };
}

export default async function SearchPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ q?: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { q } = await searchParams;
  return <InstantSearch initialQuery={q ?? ""} />;
}
