"use client";

import { useState, type FormEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { getPathname } from "@/lib/i18n/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useBotCheck } from "@/components/shop/bot-check";

type Mode = "link" | "password" | "register";

function Row({ id, label, children, hint }: { id: string; label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={id} className="label-caps block text-ink-60">{label}</label>
      {children}
      {hint && <p className="mt-1 text-[12px] text-ink-60">{hint}</p>}
    </div>
  );
}

export function SignInPanel({ next }: { next: string }) {
  const t = useTranslations("account");
  const locale = useLocale();
  const bot = useBotCheck("sign_in");
  const [mode, setMode] = useState<Mode>("link");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setBusy(true);
    setError(null);
    const url = mode === "link" ? "/api/v1/auth/magic-link" : mode === "password" ? "/api/v1/auth/login" : "/api/v1/auth/register";
    const body =
      mode === "link" ? { email: fd.email, next, locale }
      : mode === "password" ? { email: fd.email, password: fd.password }
      : { email: fd.email, password: fd.password, firstName: fd.firstName, lastName: fd.lastName, acceptsMarketing: fd.acceptsMarketing === "on" };
    const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...(await bot.headers()) }, body: JSON.stringify(body) });
    bot.reset();
    const json = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) {
      const fieldMsg = json?.error?.fields && (Object.values(json.error.fields)[0] as string[] | undefined)?.[0];
      return setError(fieldMsg ?? json?.error?.message ?? t("error"));
    }
    if (mode === "link") return setSentTo(fd.email ?? "");
    // A full navigation: the client router may still hold the pre-sign-in redirect for this URL.
    window.location.assign(getPathname({ href: next, locale }));
  }

  const tabs: [Mode, string][] = [["link", t("linkTab")], ["password", t("passwordTab")], ["register", t("registerTab")]];

  return (
    <div className="mt-10">
      <div role="tablist" className="flex gap-6 border-b border-line">
        {tabs.map(([m, label]) => (
          <button key={m} role="tab" type="button" aria-selected={mode === m} onClick={() => { setMode(m); setError(null); setSentTo(null); }} className={cn("label-caps -mb-px border-b pb-3", mode === m ? "border-ink text-ink" : "border-transparent text-ink-60")}>
            {label}
          </button>
        ))}
      </div>
      {sentTo ? (
        <p role="status" className="mt-10 text-[15px] leading-relaxed" data-testid="link-sent">{t("linkSent", { email: sentTo })}</p>
      ) : (
        <form onSubmit={submit} className="mt-10 space-y-7" data-testid={`form-${mode}`}>
          {mode === "register" && (
            <div className="grid grid-cols-2 gap-6">
              <Row id="firstName" label={t("firstName")}><Input id="firstName" name="firstName" autoComplete="given-name" required /></Row>
              <Row id="lastName" label={t("lastName")}><Input id="lastName" name="lastName" autoComplete="family-name" required /></Row>
            </div>
          )}
          <Row id="email" label={t("email")}><Input id="email" name="email" type="email" autoComplete="email" required /></Row>
          {mode !== "link" && (
            <Row id="password" label={t("password")} hint={mode === "register" ? t("passwordHint") : undefined}>
              <Input id="password" name="password" type="password" autoComplete={mode === "register" ? "new-password" : "current-password"} required minLength={mode === "register" ? 10 : undefined} />
            </Row>
          )}
          {mode === "register" && (
            <label className="flex cursor-pointer items-center gap-3 text-[14px]"><input type="checkbox" name="acceptsMarketing" className="size-4 accent-[var(--ink)]" />{t("marketing")}</label>
          )}
          {error && <p role="alert" className="text-[13px] text-danger">{error}</p>}
          {bot.widget}
          <Button type="submit" size="lg" className="w-full" disabled={busy}>
            {mode === "link" ? t("sendLink") : mode === "password" ? t("signIn") : t("register")}
          </Button>
        </form>
      )}
    </div>
  );
}
