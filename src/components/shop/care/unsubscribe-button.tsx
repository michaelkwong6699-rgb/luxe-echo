"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

export function UnsubscribeButton({ token, recipient }: { token: string; recipient: string | null }) {
  const t = useTranslations("care.unsubscribe");
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");
  if (state === "done") return <p role="status" className="mt-10 text-[16px]" data-testid="unsubscribe-done">{t("done")}</p>;
  return (
    <div className="mt-10">
      <Button variant="outline" disabled={state === "sending"} data-testid="unsubscribe-confirm" onClick={async () => {
        setState("sending");
        try {
          const res = await fetch("/api/v1/unsubscribe", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ t: token, ...(recipient && { r: recipient }) }) });
          setState(res.ok ? "done" : "error");
        } catch {
          setState("error");
        }
      }}>{t("confirm")}</Button>
      {state === "error" && <p role="alert" className="mt-4 text-[13px] text-danger">{t("error")}</p>}
    </div>
  );
}
