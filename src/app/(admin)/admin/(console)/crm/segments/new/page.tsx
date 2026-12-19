import { PageHeader } from "@/components/admin/ui";
import { SegmentEditor } from "@/components/admin/crm/segment-editor";
import { db } from "@/lib/db";
import { requireStaffPage } from "@/modules/staff/guard";

export default async function NewSegmentPage() {
  await requireStaffPage("crm");
  const categories = await db.category.findMany({ orderBy: { position: "asc" }, select: { slug: true, name: true } });
  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Segments" title="New segment" />
      <SegmentEditor categories={categories} initial={{ name: "", description: "", isDynamic: true, rules: { combinator: "and", rules: [] } }} />
    </div>
  );
}
