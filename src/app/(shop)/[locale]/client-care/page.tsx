import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/lib/i18n/navigation";
import { buttonVariants } from "@/components/ui/button";
import { ContactForm } from "@/components/shop/care/contact-form";
import { BRAND } from "@/lib/brand";
import { alternates } from "@/lib/seo";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "care" });
  return { title: t("title"), description: t("metaDescription"), alternates: alternates(locale, "/client-care") };
}

export default async function ClientCarePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "care" });
  return (
    <>
      <header className="max-w-[720px]">
        <h1 className="display text-[56px] font-light md:text-[72px]">{t("title")}</h1>
        <p className="mt-6 text-[16px] leading-relaxed text-ink-60">{t("intro")}</p>
      </header>
      <div className="mt-16 grid gap-16 lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-24">
        <section aria-labelledby="write">
          <h2 id="write" className="display text-[32px]">{t("writeTitle")}</h2>
          <ContactForm />
        </section>
        <aside className="space-y-14">
          <section aria-labelledby="book" className="border-t border-line pt-8">
            <h2 id="book" className="display text-[28px]">{t("bookTitle")}</h2>
            <p className="mt-4 text-[14px] leading-relaxed text-ink-60">{t("bookBody")}</p>
            <Link href="/client-care/appointment" className={`${buttonVariants({ variant: "outline" })} mt-6`} data-testid="care-book">{t("bookCta")}</Link>
          </section>
          <section aria-labelledby="by-email" className="border-t border-line pt-8">
            <h2 id="by-email" className="display text-[28px]">{t("emailTitle")}</h2>
            <a href={`mailto:${BRAND.careEmail}`} className="link-hair mt-4 inline-block text-[15px]">{BRAND.careEmail}</a>
          </section>
          <section id="aftercare" aria-labelledby="aftercare-title" className="scroll-mt-28 border-t border-line pt-8">
            <h2 id="aftercare-title" className="display text-[28px]">{t("aftercareTitle")}</h2>
            <p className="mt-4 text-[14px] leading-relaxed text-ink-60">{t("aftercareBody")}</p>
            <Link href="/client-care/appointment?topic=aftercare" className="link-hair label-caps mt-6 inline-block">{t("aftercareCta")}</Link>
          </section>
        </aside>
      </div>
    </>
  );
}
