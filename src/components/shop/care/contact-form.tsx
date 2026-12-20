"use client";

import { useState, type FormEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useBotCheck } from "@/components/shop/bot-check";

export function ContactForm() {
  const t = useTranslations("care.form");
  const locale = useLocale();
  const bot = useBotCheck("contact");
  const [state, setState] = useState<"idle" | "sending" | "error" | "limited">("idle");
  const [ref, setRef] = useState<string | null>(null);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setState("sending");
    try {
      const res = await fetch("/api/v1/client-care/contact", { method: "POST", headers: { "Content-Type": "application/json", ...(await bot.headers()) }, body: JSON.stringify({ ...f, locale }) });
      const json = await res.json().catch(() => ({}));
      bot.reset();
      if (res.ok) return setRef(json.data.ref);
      setState(res.status === 429 ? "limited" : "error");
    } catch {
      setState("error");
    }
  }

  if (ref) return <p role="status" className="mt-8 max-w-[560px] text-[16px] leading-relaxed" data-testid="care-sent">{t("sent", { ref })}</p>;

  const field = "label-caps mt-8 block text-ink-60";
  return (
    <form onSubmit={onSubmit} className="max-w-[560px]">
      <div className="grid gap-x-8 md:grid-cols-2">
        <label className={field}>{t("name")}<Input name="name" required autoComplete="name" maxLength={120} className="mt-1 normal-case tracking-normal text-ink" /></label>
        <label className={field}>{t("email")}<Input name="email" type="email" required autoComplete="email" className="mt-1 normal-case tracking-normal text-ink" /></label>
      </div>
      <label className={field}>{t("subject")}<Input name="subject" required minLength={2} maxLength={140} className="mt-1 normal-case tracking-normal text-ink" /></label>
      <label className={field}>{t("order")}<Input name="orderNumber" placeholder={t("orderHint")} pattern="[Ll][Ee]-\d{4}-\d{4,}" className="mt-1 normal-case tracking-normal text-ink" /></label>
      <label className={field}>{t("message")}
        <textarea name="message" required minLength={5} maxLength={5000} rows={6} className="mt-3 w-full rounded-none border border-current/40 bg-transparent p-3 text-[15px] normal-case tracking-normal text-ink focus:border-current focus:outline-none" />
      </label>
      {bot.widget}
      <div className="mt-8 flex flex-wrap items-center gap-6">
        <Button type="submit" disabled={state === "sending"} data-testid="care-submit">{state === "sending" ? t("sending") : t("submit")}</Button>
        {(state === "error" || state === "limited") && <p role="alert" className="text-[13px] text-danger">{state === "limited" ? t("rateLimited") : t("error")}</p>}
      </div>
    </form>
  );
}
