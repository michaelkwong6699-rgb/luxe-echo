import Link from "next/link";
import { PageHeader } from "@/components/admin/ui";
import { AvailabilityEditor } from "@/components/admin/crm/availability-editor";
import { getAvailability } from "@/modules/crm/appointments";
import { requireStaffPage } from "@/modules/staff/guard";

export default async function AvailabilityPage() {
  await requireStaffPage("appointments");
  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Appointments" title="Opening hours" actions={<Link href="/admin/appointments" className="link-hair text-[13px]">Appointments</Link>}>
        The slots clients can choose from. Booked appointments are kept if you change the hours.
      </PageHeader>
      <AvailabilityEditor initial={await getAvailability()} />
    </div>
  );
}
