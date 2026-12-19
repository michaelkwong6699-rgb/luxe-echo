import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/lib/i18n/navigation";
import { ManageAppointment } from "@/components/shop/care/manage-appointment";
import { getAppointmentForClient } from "@/modules/crm/appointments";

export const metadata: Metadata = { robots: { index: false } };

type Props = { params: Promise<{ locale: string; id: string }>; searchParams: Promise<{ key?: string }> };

export default async function ManageAppointmentPage({ params, searchParams }: Props) {
  const { locale, id } = await params;
  const { key } = await searchParams;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "care.manage" });
  const a = /^[0-9a-f-]{36}$/i.test(id) ? await getAppointmentForClient(id, key ?? null) : null;
  return (
    <div className="max-w-[720px]">
      <h1 className="display text-[48px] font-light md:text-[64px]">{t("title")}</h1>
      {a ? <ManageAppointment initial={a} accessKey={key!} /> : (
        <>
          <p role="alert" className="mt-8 text-[16px] text-ink-60">{t("invalid")}</p>
          <Link href="/client-care/appointment" className="link-hair label-caps mt-8 inline-block">{t("bookAgain")}</Link>
        </>
      )}
    </div>
  );
}
