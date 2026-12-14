"use client";

import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export interface Country { code: string; name: string }
export type FieldErrors = Record<string, string[] | undefined>;

export function Field({ id, label, error, className, children }: { id: string; label: string; error?: string; className?: string; children: React.ReactNode }) {
  return (
    <div className={className}>
      <label htmlFor={id} className="label-caps block text-ink-60">{label}</label>
      {children}
      {error && <p id={`${id}-error`} className="mt-1 text-[12px] text-danger">{error}</p>}
    </div>
  );
}

const FIELDS = [
  ["firstName", "given-name", true, "md:col-span-1"],
  ["lastName", "family-name", true, "md:col-span-1"],
  ["company", "organization", false, "md:col-span-2"],
  ["line1", "address-line1", true, "md:col-span-2"],
  ["line2", "address-line2", false, "md:col-span-2"],
  ["city", "address-level2", true, "md:col-span-1"],
  ["postalCode", "postal-code", true, "md:col-span-1"],
  ["region", "address-level1", false, "md:col-span-1"],
  ["phone", "tel", true, "md:col-span-1"],
] as const;

export function AddressFields({
  prefix,
  countries,
  defaults,
  errors,
  onCountryChange,
}: {
  prefix: string;
  countries: Country[];
  defaults?: Partial<Record<string, string>>;
  errors: FieldErrors;
  onCountryChange?: (code: string) => void;
}) {
  const t = useTranslations("checkout");
  const err = (k: string) => errors[`${prefix}.${k}`]?.[0];
  return (
    <div className="grid gap-x-6 gap-y-7 md:grid-cols-2">
      <Field id={`${prefix}-country`} label={t("country")} error={err("country")} className="md:col-span-2">
        <select
          id={`${prefix}-country`}
          name={`${prefix}.country`}
          required
          autoComplete={`${prefix === "shipping" ? "shipping" : "billing"} country`}
          defaultValue={defaults?.country ?? ""}
          onChange={(e) => onCountryChange?.(e.target.value)}
          aria-invalid={!!err("country")}
          className="h-12 w-full cursor-pointer rounded-none border-0 border-b border-current/40 bg-transparent text-[15px] focus:border-current focus:outline-none"
        >
          <option value="" disabled>—</option>
          {countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
        </select>
      </Field>
      {FIELDS.map(([name, auto, required, span]) => (
        <Field key={name} id={`${prefix}-${name}`} label={t(name)} error={err(name)} className={cn(span)}>
          <Input
            id={`${prefix}-${name}`}
            name={`${prefix}.${name}`}
            autoComplete={`${prefix === "shipping" ? "shipping" : "billing"} ${auto}`}
            required={required}
            type={name === "phone" ? "tel" : "text"}
            defaultValue={defaults?.[name] ?? ""}
            aria-invalid={!!err(name)}
            aria-describedby={err(name) ? `${prefix}-${name}-error` : undefined}
          />
        </Field>
      ))}
    </div>
  );
}
