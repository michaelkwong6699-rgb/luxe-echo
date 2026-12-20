import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/lib/i18n/navigation";
import { alternates } from "@/lib/seo";
import { listPosts } from "@/modules/cms/journal";

export const revalidate = 300;
// Cached on first visit (ISR, DESIGN.md §10); nothing is prebuilt, so the build needs no database.
export async function generateStaticParams() {
  return [];
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "journal" });
  return { title: t("title"), description: t("description"), alternates: alternates(locale, "/journal") };
}

export default async function JournalPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("journal");
  const posts = await listPosts(locale);
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" });
  return (
    <div className="container-luxe pb-24 pt-16 md:pb-36 md:pt-24">
      <p className="label-caps text-ink-60">{t("eyebrow")}</p>
      <h1 className="display mt-4 text-[48px] font-light md:text-[72px]">{t("title")}</h1>
      <p className="measure mt-6 text-ink-60">{t("description")}</p>
      {posts.length === 0 ? (
        <p className="mt-16 text-ink-60" data-testid="journal-empty">{t("empty")}</p>
      ) : (
        <ol className="mt-16 divide-y divide-line border-y border-line">
          {posts.map((p) => (
            <li key={p.slug} className="py-10" lang={p.locale}>
              <p className="label-caps text-ink-60"><time dateTime={p.publishedAt!.toISOString()}>{date.format(p.publishedAt!)}</time></p>
              <h2 className="display mt-3 text-[32px] font-light">
                <Link href={`/journal/${p.slug}`} className="link-hair">{p.title}</Link>
              </h2>
              {p.excerpt && <p className="measure mt-4 text-ink-60">{p.excerpt}</p>}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
