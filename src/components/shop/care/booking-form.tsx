"use client";

import { useState, type FormEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { SlotPicker, useWhen } from "./slot-picker";
import { useBotCheck } from "@/components/shop/bot-check";

const TOPICS = ["choosing", "fit", "made_to_order", "aftercare"] as const;

export function BookingForm({ initialTopic }: { initialTopic: (typeof TOPICS)[number] }) {
  const t = useTranslations("care.appointment");
  const locale = useLocale();
  const bot = useBotCheck("booking");
  const when = useWhen();
  const [topic, setTopic] = useState(initialTopic);
  const [slot, setSlot] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "error" | "taken">("idle");
  const [done, setDone] = useState<string | null>(null);
  const [refresh, setRefresh] = useState(0);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!slot) return;
    const f = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    setState("sending");
    try {
      const res = await fetch("/api/v1/appointments", {
        method: "POST", headers: { "Content-Type": "application/json", ...(await bot.headers()) },
        body: JSON.stringify({ name: f.name, email: f.email, phone: f.phone || null, notes: f.notes || null, topic, startsAt: slot, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, locale }),
      });
        bot.reset();
      if (res.ok) return setDone(slot);
      if (res.status === 409) { setSlot(""); setRefresh((n) => n + 1); return setState("taken"); }
      setState("error");
    } catch {
      setState("error");
    }
  }

  if (done) return <p role="status" className="mt-12 max-w-[640px] text-[17px] leading-relaxed" data-testid="booking-done">{t("requested", { when: when(done) })}</p>;

  const field = "label-caps mt-8 block text-ink-60";
  return (
    <form onSubmit={onSubmit} className="mt-14 grid gap-16 lg:grid-cols-[minmax(0,1fr)_420px] lg:gap-24">
      <div>
        <fieldset>
          <legend className="display text-[28px]">{t("topic")}</legend>
          <div className="mt-5 flex flex-wrap gap-2">
            {TOPICS.map((k) => (
              <button key={k} type="button" aria-pressed={topic === k} onClick={() => setTopic(k)} className={cn("border px-4 py-2 text-[14px] transition-colors", topic === k ? "border-ink" : "border-line text-ink-60 hover:border-ink")}>{t(`topics.${k}`)}</button>
            ))}
          </div>
        </fieldset>
        <h2 className="display mt-14 text-[28px]">{t("chooseTime")}</h2>
        <SlotPicker value={slot} onChange={(s) => { setSlot(s); setState("idle"); }} refreshKey={refresh} />
      </div>
      <div>
        <h2 className="display text-[28px]">{t("details")}</h2>
        <label className={field}>{t("name")}<Input name="name" required autoComplete="name" maxLength={120} className="mt-1 normal-case tracking-normal text-ink" /></label>
        <label className={field}>{t("email")}<Input name="email" type="email" required autoComplete="email" className="mt-1 normal-case tracking-normal text-ink" /></label>
        <label className={field}>{t("phone")}<Input name="phone" type="tel" autoComplete="tel" maxLength={30} className="mt-1 normal-case tracking-normal text-ink" /></label>
        <label className={field}>{t("notes")}<textarea name="notes" maxLength={1000} rows={4} className="mt-3 w-full rounded-none border border-current/40 bg-transparent p-3 text-[15px] normal-case tracking-normal text-ink focus:border-current focus:outline-none" /></label>
        {slot && <p className="mt-8 text-[15px]" data-testid="booking-chosen">{when(slot)}</p>}
        {bot.widget}
        <Button type="submit" className="mt-6 w-full" disabled={!slot || state === "sending"} data-testid="booking-submit">{state === "sending" ? t("sending") : t("submit")}</Button>
        {state === "taken" && <p role="alert" className="mt-4 text-[13px] text-danger">{t("taken")}</p>}
        {state === "error" && <p role="alert" className="mt-4 text-[13px] text-danger">{t("error")}</p>}
      </div>
    </form>
  );
}
