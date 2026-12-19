"use client";

import { useState, type FormEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Msg = { id: string; authorType: string; body: string; createdAt: string };

export function TicketThread({ number, accessKey, initial }: { number: number; accessKey: string; initial: { status: string; messages: Msg[] } }) {
  const t = useTranslations("care.messages");
  const locale = useLocale();
  const [data, setData] = useState(initial);
  const [body, setBody] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "error" | "closed">(initial.status === "closed" ? "closed" : "idle");
  const fmt = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" });

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setState("sending");
    try {
      const res = await fetch(`/api/v1/client-care/messages/${number}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: accessKey, message: body }) });
      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        setData({ status: json.data.status, messages: json.data.messages.map((m: Msg) => ({ ...m, createdAt: new Date(m.createdAt).toISOString() })) });
        setBody("");
        setState("sent");
      } else setState(res.status === 409 ? "closed" : "error");
    } catch {
      setState("error");
    }
  }

  return (
    <div className="mt-6">
      <p className="text-[14px] text-ink-60" data-testid="thread-status">{t(`status.${data.status as "open"}`)}</p>
      <ol className="mt-10 space-y-6" data-testid="client-thread">
        {data.messages.map((m) => (
          <li key={m.id} className={cn("border-t pt-5", m.authorType === "staff" ? "border-ink" : "border-line")} data-testid={`client-msg-${m.authorType}`}>
            <p className="label-caps text-ink-60">{m.authorType === "staff" ? t("us") : t("you")} · {fmt.format(new Date(m.createdAt))}</p>
            <p className="mt-3 whitespace-pre-line text-[15px] leading-relaxed">{m.body}</p>
          </li>
        ))}
      </ol>
      {state === "closed" ? <p className="mt-12 text-[14px] text-ink-60">{t("closed")}</p> : (
        <form onSubmit={onSubmit} className="mt-12 border-t border-line pt-8">
          <label className="label-caps block text-ink-60">{t("reply")}
            <textarea value={body} onChange={(e) => setBody(e.target.value)} required maxLength={5000} rows={5} className="mt-3 w-full rounded-none border border-current/40 bg-transparent p-3 text-[15px] normal-case tracking-normal text-ink focus:border-current focus:outline-none" data-testid="client-reply" />
          </label>
          <div className="mt-6 flex flex-wrap items-center gap-6">
            <Button type="submit" disabled={state === "sending" || !body.trim()} data-testid="client-reply-send">{state === "sending" ? t("sending") : t("send")}</Button>
            {state === "sent" && <p role="status" className="text-[14px]">{t("sent")}</p>}
            {state === "error" && <p role="alert" className="text-[13px] text-danger">{t("error")}</p>}
          </div>
        </form>
      )}
    </div>
  );
}
