import { PageHeader } from "@/components/admin/ui";
import { StaffManager } from "@/components/admin/settings/staff-manager";
import { listStaff } from "@/modules/settings/admin";
import { requireStaffPage } from "@/modules/staff/guard";

export default async function StaffPage() {
  const me = await requireStaffPage("staff");
  const rows = await listStaff();
  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Owner" title="Staff">Every account signs in with a password and an authenticator app.</PageHeader>
      <StaffManager me={me.id} rows={rows.map((r) => ({ id: r.id, email: r.email, name: r.name, role: r.role, active: r.active, lastLoginAt: r.lastLoginAt?.toISOString() ?? null, enrolled: Boolean(r.twoFactorEnabledAt) }))} />
    </div>
  );
}
