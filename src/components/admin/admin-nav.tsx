"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { can, type Area, type StaffRole } from "@/lib/rbac";
import { cn } from "@/lib/utils";

const ITEMS: { href: string; label: string; area?: Area | Area[] }[] = [
  { href: "/admin", label: "Dashboard" },
  { href: "/admin/orders", label: "Orders", area: ["orders.read", "qc", "shipping"] },
  { href: "/admin/products", label: "Products", area: "products" },
  { href: "/admin/customers", label: "Clients", area: "customers" },
  { href: "/admin/tickets", label: "Client Care", area: "tickets" },
  { href: "/admin/appointments", label: "Appointments", area: "appointments" },
  { href: "/admin/crm/leads", label: "Leads", area: "crm" },
  { href: "/admin/crm/segments", label: "Segments", area: "crm" },
  { href: "/admin/crm/campaigns", label: "Campaigns", area: "crm" },
  { href: "/admin/crm/automations", label: "Automations", area: "crm" },
  { href: "/admin/settings", label: "Settings", area: "settings" },
  { href: "/admin/settings/staff", label: "Staff", area: "staff" },
];

export function AdminNav({ role }: { role: StaffRole }) {
  const path = usePathname();
  const visible = ITEMS.filter((i) => !i.area || (Array.isArray(i.area) ? i.area : [i.area]).some((a) => can(role, a)));
  return (
    <nav className="mt-8 flex flex-wrap gap-x-5 gap-y-2 lg:flex-col" aria-label="Admin">
      {visible.map((i) => {
        const active = i.href === "/admin" ? path === "/admin" : path === i.href || (path.startsWith(`${i.href}/`) && !visible.some((o) => o.href !== i.href && o.href.startsWith(i.href) && path.startsWith(o.href)));
        return (
          <Link key={i.href} href={i.href} className={cn("text-[14px] transition-colors", active ? "text-ink" : "text-ink-60 hover:text-ink")} aria-current={active ? "page" : undefined}>
            {i.label}
          </Link>
        );
      })}
    </nav>
  );
}
