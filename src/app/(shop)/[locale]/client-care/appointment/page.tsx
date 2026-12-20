import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { BookingForm } from "@/components/shop/care/booking-form";
import { alternates } from "@/lib/seo";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "care.appointment" });
  return { title: t("title"), alternates: alternates(locale, "/client-care/appointment") };
}

const TOPICS = ["choosing", "fit", "made_to_order", "aftercare"] as const;

export default async function AppointmentPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ topic?: string }> }) {
  const { locale } = await params;
  const { topic } = await searchParams;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "care.appointment" });
  return (
    <>
      <header className="max-w-[720px]">
        <h1 className="display text-[48px] font-light md:text-[64px]">{t("title")}</h1>
        <p className="mt-6 text-[16px] leading-relaxed text-ink-60">{t("intro")}</p>
      </header>
      <BookingForm initialTopic={(TOPICS as readonly string[]).includes(topic ?? "") ? (topic as (typeof TOPICS)[number]) : "choosing"} />
    </>
  );
}
