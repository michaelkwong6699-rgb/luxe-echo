"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { adminFetch } from "./fetch";
import { inputCls, labelCls } from "./ui";

type Step = "password" | "enroll" | "verify";

export function LoginFlow() {
  const [step, setStep] = useState<Step>("password");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [enroll, setEnroll] = useState<{ secret: string; qrSvg: string } | null>(null);

  useEffect(() => {
    if (step !== "enroll") return;
    void adminFetch<{ enrolled: boolean; secret?: string; qrSvg?: string }>("/api/v1/admin/auth/enroll").then((r) => {
      if (r.ok && r.data && !r.data.enrolled) setEnroll({ secret: r.data.secret!, qrSvg: r.data.qrSvg! });
      else if (r.ok) setStep("verify");
      else { setError(r.error!.message); setStep("password"); }
    });
  }, [step]);

  async function submitPassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    const r = await adminFetch<{ step: "enroll" | "verify" }>("/api/v1/admin/auth/login", "POST", { email: fd.get("email"), password: fd.get("password") });
    setBusy(false);
    if (!r.ok) return setError(r.error!.message);
    setStep(r.data!.step);
  }

  async function submitCode(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setBusy(true);
    setError(null);
    const r = await adminFetch("/api/v1/admin/auth/verify", "POST", { code: String(fd.get("code") ?? "") });
    if (r.ok) return window.location.assign("/admin");
    setBusy(false);
    if (r.error?.code === "expired") setStep("password");
    setError(r.error?.fields?.code?.[0] ?? r.error!.message);
  }

  return (
    <div className="mt-10">
      {error && <p role="alert" className="mb-6 border border-danger/40 px-4 py-3 text-[13px] text-danger">{error}</p>}

      {step === "password" && (
        <form onSubmit={submitPassword} className="space-y-5" data-testid="admin-login">
          <div>
            <label htmlFor="email" className={labelCls}>Email</label>
            <input id="email" name="email" type="email" autoComplete="username" required className={inputCls} />
          </div>
          <div>
            <label htmlFor="password" className={labelCls}>Password</label>
            <input id="password" name="password" type="password" autoComplete="current-password" required className={inputCls} />
          </div>
          <Button type="submit" className="w-full" disabled={busy}>{busy ? "Checking…" : "Continue"}</Button>
        </form>
      )}

      {step === "enroll" && (
        <div data-testid="admin-enroll">
          <p className="text-[14px] leading-relaxed">Two-step verification is required for the admin. Scan this code with an authenticator app, then enter the 6-digit code it shows.</p>
          {enroll ? (
            <>
              <div className="mx-auto mt-6 size-48" aria-label="Authenticator QR code" dangerouslySetInnerHTML={{ __html: enroll.qrSvg }} />
              <p className="mt-4 text-[12px] text-ink-60">Can&apos;t scan? Enter this key: <code className="break-all text-ink" data-testid="totp-secret">{enroll.secret}</code></p>
            </>
          ) : (
            <p className="mt-6 text-[13px] text-ink-60">Preparing…</p>
          )}
          <CodeForm onSubmit={submitCode} busy={busy} label="Confirm and sign in" />
        </div>
      )}

      {step === "verify" && (
        <div data-testid="admin-verify">
          <p className="text-[14px] leading-relaxed">Enter the 6-digit code from your authenticator app.</p>
          <CodeForm onSubmit={submitCode} busy={busy} label="Sign in" />
        </div>
      )}
    </div>
  );
}

function CodeForm({ onSubmit, busy, label }: { onSubmit: (e: FormEvent<HTMLFormElement>) => void; busy: boolean; label: string }) {
  return (
    <form onSubmit={onSubmit} className="mt-6 space-y-5">
      <div>
        <label htmlFor="code" className={labelCls}>Authentication code</label>
        <input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="\d{3}\s?\d{3}" maxLength={7} required autoFocus className={`${inputCls} tracking-[0.3em]`} />
      </div>
      <Button type="submit" className="w-full" disabled={busy}>{busy ? "Verifying…" : label}</Button>
    </form>
  );
}
