"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/lib/i18n/navigation";
import { Button } from "@/components/ui/button";
import { SlotPicker, useWhen } from "./slot-picker";

interface Appt { id: string; name: string; topic: string; startsAt: string; durationMin: number; status: string; meetingUrl: string | null; timeZone: string; canChange: boolean }

export function ManageAppointment({ initial, accessKey }: { initial: Appt; accessKey: string }) {
  const t = useTranslations("care.manage");
  const tt = useTranslations("care.appointment");
  const when = useWhen();
  const [a, setA] = useState(initial);
  const [moving, setMoving] = useState(false);
  const [slot, setSlot] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  async function change(body: Record<string, unknown>, ok: (a: Appt) => string) {
    setBusy(true);
    setNote(null);
    try {
      const res = await fetch(`/api/v1/appointments/${a.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: accessKey, ...body }) });
      const json = await res.json().catch(() => ({}));
      if (res.ok) { setA(json.data); setMoving(false); setSlot(""); setNote({ tone: "ok", text: ok(json.data) }); }
      else setNote({ tone: "err", text: res.status === 409 && json.error?.code === "locked" ? t("locked") : res.status === 409 ? tt("taken") : t("error") });
    } catch {
      setNote({ tone: "err", text: t("error") });
    }
    setBusy(false);
  }

  const topicKey = (["choosing", "fit", "made_to_order", "aftercare"].includes(a.topic) ? a.topic : "choosing") as "choosing";
  return (
    <div className="mt-10">
      {note && <p role={note.tone === "err" ? "alert" : "status"} className={note.tone === "err" ? "mb-8 text-[14px] text-danger" : "mb-8 text-[15px]"} data-testid="manage-note">{note.text}</p>}
      <dl className="grid grid-cols-[120px_1fr] gap-y-4 border-t border-line pt-8 text-[15px]">
        <dt className="label-caps pt-1 text-ink-60">{t("when")}</dt><dd data-testid="manage-when">{when(a.startsAt)}</dd>
        <dt className="label-caps pt-1 text-ink-60">{t("topic")}</dt><dd>{tt(`topics.${topicKey}`)}</dd>
        <dt className="label-caps pt-1 text-ink-60" />
        <dd data-testid="manage-status">{t(`status.${a.status as "requested"}`)}</dd>
      </dl>
      <div className="mt-10 flex flex-wrap items-center gap-6">
        {a.meetingUrl && <a href={a.meetingUrl} target="_blank" rel="noreferrer" className="link-hair label-caps">{t("join")}</a>}
        {a.status !== "cancelled" && <a href={`/api/v1/appointments/${a.id}/ics?key=${encodeURIComponent(accessKey)}`} className="link-hair label-caps" data-testid="manage-ics">{t("calendar")}</a>}
      </div>
      {a.canChange && (
        <div className="mt-12 border-t border-line pt-8">
          {!moving ? (
            <div className="flex flex-wrap gap-4">
              <Button variant="outline" onClick={() => setMoving(true)} data-testid="manage-move">{t("move")}</Button>
              <Button variant="ghost" disabled={busy} onClick={() => { if (confirm(t("cancelConfirm"))) void change({ action: "cancel" }, () => t("cancelled")); }} data-testid="manage-cancel">{t("cancel")}</Button>
            </div>
          ) : (
            <>
              <SlotPicker value={slot} onChange={setSlot} />
              <Button className="mt-8" disabled={!slot || busy} onClick={() => change({ action: "reschedule", startsAt: slot }, (n) => t("moved", { when: when(n.startsAt) }))} data-testid="manage-move-submit">{t("moveSubmit")}</Button>
            </>
          )}
        </div>
      )}
      {a.status === "cancelled" && <Link href="/client-care/appointment" className="link-hair label-caps mt-10 inline-block">{t("bookAgain")}</Link>}
    </div>
  );
}
