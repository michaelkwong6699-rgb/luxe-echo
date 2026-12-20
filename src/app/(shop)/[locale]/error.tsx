"use client";

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { reportClientError } from "@/components/error-reporter";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useTranslations("common");
  useEffect(() => {
    console.error(error);
    reportClientError(error, { digest: error.digest });
  }, [error]);
  return (
    <div className="container-luxe flex min-h-[60vh] flex-col items-start justify-center py-24">
      <h1 className="display text-[48px]">{t("error")}</h1>
      <Button className="mt-10" onClick={reset}>{t("retry")}</Button>
    </div>
  );
}
