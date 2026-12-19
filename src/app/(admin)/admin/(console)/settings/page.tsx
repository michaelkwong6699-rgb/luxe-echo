import Link from "next/link";
import { PageHeader } from "@/components/admin/ui";
import { PaymentSettings } from "@/components/admin/settings/payment-settings";
import { SecuritySettings } from "@/components/admin/settings/security-settings";
import { paymentSettingsView } from "@/modules/settings/admin";
import { requireStaffPage } from "@/modules/staff/guard";
import { securitySettings } from "@/modules/staff/service";

export default async function SettingsPage() {
  const staff = await requireStaffPage("settings");
  const [payments, security] = await Promise.all([paymentSettingsView(), securitySettings()]);
  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Owner" title="Settings" actions={<Link href="/admin/settings/staff" className="link-hair text-[13px]">Staff accounts</Link>} />
      <PaymentSettings initial={payments} />
      <SecuritySettings initial={security.ipAllowlist} yourIp={staff.ip} />
    </div>
  );
}
