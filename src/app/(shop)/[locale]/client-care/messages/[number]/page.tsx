import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/lib/i18n/navigation";
import { TicketThread } from "@/components/shop/care/ticket-thread";
import { getTicketForClient } from "@/modules/crm/tickets";

export const metadata: Metadata = { robots: { index: false } };

type Props = { params: Promise<{ locale: string; number: string }>; searchParams: Promise<{ key?: string }> };

export default async function MessagesPage({ params, searchParams }: Props) {
  const { locale, number } = await params;
  const { key } = await searchParams;
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: "care.messages" });
  const n = /^\d{1,9}$/.test(number) ? Number(number) : 0;
  const ticket = n ? await getTicketForClient(n, key ?? null) : null;
  if (!ticket) {
    return (
      <div className="max-w-[720px]">
        <h1 className="display text-[48px] font-light">{t("title")}</h1>
        <p role="alert" className="mt-8 text-[16px] text-ink-60">{t("invalid")}</p>
        <Link href="/client-care" className="link-hair label-caps mt-8 inline-block">{(await getTranslations({ locale, namespace: "care" }))("title")}</Link>
      </div>
    );
  }
  return (
    <div className="max-w-[760px]">
      <p className="label-caps text-ink-60">{ticket.ref}</p>
      <h1 className="display mt-3 text-[40px] font-light md:text-[52px]">{ticket.subject}</h1>
      <TicketThread number={n} accessKey={key!} initial={{ status: ticket.status, messages: ticket.messages.map((m) => ({ ...m, createdAt: m.createdAt.toISOString() })) }} />
    </div>
  );
}
