"use client";

import { useId, useState, type FormEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useBotCheck } from "@/components/shop/bot-check";

type State = "idle" | "submitting" | "success" | "error";

export function NewsletterForm({ className }: { className?: string }) {
  const t = useTranslations("home.newsletter");
  const locale = useLocale();
  const bot = useBotCheck("newsletter");
  const id = useId();
  const [state, setState] = useState<State>("idle");

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const email = new FormData(e.currentTarget).get("email");
    setState("submitting");
    try {
      const res = await fetch("/api/v1/newsletter", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(await bot.headers()) },
        body: JSON.stringify({ email, locale }),
      });
        bot.reset();
      setState(res.ok ? "success" : "error");
    } catch {
      setState("error");
    }
  }

  if (state === "success") {
    return (
      <p role="status" className={cn("text-[15px]", className)}>
        {t("success")}
      </p>
    );
  }

  return (
    <form onSubmit={onSubmit} className={className} noValidate>
      <label htmlFor={`${id}-email`} className="label-caps block text-night-muted">
        {t("emailLabel")}
      </label>
      <div className="mt-2 flex items-end gap-4">
        <Input
          id={`${id}-email`}
          name="email"
          type="email"
          required
          autoComplete="email"
          placeholder={t("emailPlaceholder")}
          aria-invalid={state === "error"}
          aria-describedby={`${id}-help`}
        />
        {bot.widget}
        <Button type="submit" variant="outline-inverse" disabled={state === "submitting"}>
          {state === "submitting" ? t("submitting") : t("submit")}
        </Button>
      </div>
      <p id={`${id}-help`} className={cn("mt-3 text-[12px]", state === "error" ? "text-[#d9a19b]" : "text-night-muted")} role={state === "error" ? "alert" : undefined}>
        {state === "error" ? t("error") : t("consent")}
      </p>
    </form>
  );
}
