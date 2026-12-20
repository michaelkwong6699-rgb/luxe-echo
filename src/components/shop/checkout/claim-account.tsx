"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { useBotCheck } from "@/components/shop/bot-check";

export function ClaimAccount({ email }: { email: string }) {
  const t = useTranslations("checkout");
  const locale = useLocale();
  const bot = useBotCheck("claim");
  const [sent, setSent] = useState(false);
  async function send() {
    await fetch("/api/v1/auth/magic-link", { method: "POST", headers: { "Content-Type": "application/json", ...(await bot.headers()) }, body: JSON.stringify({ email, locale, next: "/account" }) });
    setSent(true);
  }
  return (
    <div className="border border-line p-8">
      <h2 className="display text-[28px]">{t("createAccount")}</h2>
      <p className="mt-3 text-[14px] text-ink-60">{t("createAccountBody")}</p>
      {sent ? <p role="status" className="mt-6 text-[14px]">{t("linkSent")}</p> : <>{bot.widget}<Button variant="outline" className="mt-6" onClick={send}>{t("sendLink")}</Button></>}
    </div>
  );
}
