import Link from "next/link";
import { PageHeader } from "@/components/admin/ui";
import { MacroManager } from "@/components/admin/crm/macro-manager";
import { db } from "@/lib/db";
import { requireStaffPage } from "@/modules/staff/guard";

export default async function MacrosPage() {
  await requireStaffPage("tickets");
  const macros = await db.ticketMacro.findMany({ orderBy: { name: "asc" } });
  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Client Care" title="Saved replies" actions={<Link href="/admin/tickets" className="link-hair text-[13px]">Tickets</Link>}>
        Use {"{{first_name}}"}, {"{{order_number}}"} and {"{{ticket}}"}; they are filled in when inserted. Add a fallback with {"{{first_name|there}}"}.
      </PageHeader>
      <MacroManager macros={macros.map((m) => ({ id: m.id, name: m.name, body: m.body, setStatus: m.setStatus ?? "" }))} />
    </div>
  );
}
