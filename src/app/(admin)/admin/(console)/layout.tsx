import type { ReactNode } from "react";
import Link from "next/link";
import { Wordmark } from "@/components/shop/wordmark";
import { AdminNav } from "@/components/admin/admin-nav";
import { IdleLogout } from "@/components/admin/idle-logout";
import { SignOutButton } from "@/components/admin/sign-out-button";
import { requireStaffPage } from "@/modules/staff/guard";
import { IDLE_MINUTES } from "@/modules/staff/service";

export const dynamic = "force-dynamic";

/** Signed-in admin shell: role-filtered navigation and the 15-minute idle sign-out (DESIGN.md §9). */
export default async function ConsoleLayout({ children }: { children: ReactNode }) {
  const staff = await requireStaffPage();
  return (
    <div className="grid min-h-screen grid-cols-1 lg:grid-cols-[232px_1fr]">
      <aside className="border-b border-line bg-ivory px-6 py-6 lg:border-b-0 lg:border-r lg:py-8">
        <Link href="/admin" aria-label="Admin home"><Wordmark className="text-[14px]" /></Link>
        <AdminNav role={staff.role} />
        <div className="mt-10 border-t border-line pt-6 text-[12px] text-ink-60">
          <p className="truncate" data-testid="admin-staff">{staff.name ?? staff.email}</p>
          <p className="mt-1 uppercase tracking-[0.08em]">{staff.role}</p>
          <SignOutButton />
        </div>
      </aside>
      <main className="min-w-0 px-6 py-8 lg:px-12 lg:py-10">{children}</main>
      <IdleLogout minutes={IDLE_MINUTES} />
    </div>
  );
}
