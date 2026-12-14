import { useTranslations } from "next-intl";
import { Link } from "@/lib/i18n/navigation";
import { Button } from "@/components/ui/button";
import { EchoMark } from "@/components/shop/echo-mark";

export default function NotFound() {
  const t = useTranslations("common");
  return (
    <div className="container-luxe flex min-h-[70vh] flex-col items-start justify-center py-24">
      <EchoMark className="h-10 w-16 text-gilt" />
      <h1 className="display mt-10 text-[56px] font-light md:text-[80px]">{t("notFoundTitle")}</h1>
      <p className="measure mt-6 text-ink-60">{t("notFoundBody")}</p>
      <Button asChild className="mt-12">
        <Link href="/">{t("backHome")}</Link>
      </Button>
    </div>
  );
}
