"use client";

import { useEffect, useRef, useState } from "react";
import { Link, usePathname } from "@/lib/i18n/navigation";
import { Wordmark } from "./wordmark";

export function MobileMenu({ items, menuLabel, closeLabel }: { items: { href: string; label: string }[]; menuLabel: string; closeLabel: string }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const closeRef = useRef<HTMLButtonElement>(null);
  const openRef = useRef<HTMLButtonElement>(null);

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    const opener = openRef.current;
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
      opener?.focus();
    };
  }, [open]);

  return (
    <>
      <button ref={openRef} type="button" className="label-caps" aria-expanded={open} aria-controls="mobile-menu" onClick={() => setOpen(true)}>
        {menuLabel}
      </button>
      {open && (
        <div id="mobile-menu" role="dialog" aria-modal="true" aria-label={menuLabel} className="fixed inset-0 z-50 flex flex-col bg-paper rise">
          <div className="container-luxe flex h-[72px] items-center justify-between border-b border-line">
            <Wordmark className="text-[19px]" />
            <button ref={closeRef} type="button" className="label-caps" onClick={() => setOpen(false)}>
              {closeLabel}
            </button>
          </div>
          <nav aria-label="Mobile" className="container-luxe flex-1 pt-10">
            <ul className="space-y-6">
              {items.map((i) => (
                <li key={i.href}>
                  <Link href={i.href} className="display text-[40px]">
                    {i.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      )}
    </>
  );
}
