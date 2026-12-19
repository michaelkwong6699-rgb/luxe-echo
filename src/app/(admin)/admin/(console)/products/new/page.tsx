import { PageHeader } from "@/components/admin/ui";
import { ProductForm } from "@/components/admin/products/product-form";
import { productFormOptions } from "@/components/admin/products/load";
import { requireStaffPage } from "@/modules/staff/guard";

export default async function NewProductPage() {
  await requireStaffPage("products");
  const opts = await productFormOptions();
  const categoryId = opts.categories[0]?.id ?? "";
  return (
    <div className="space-y-8">
      <PageHeader eyebrow="Catalogue" title="New product">Create a draft, then add variants and images before making it active.</PageHeader>
      <ProductForm
        {...opts}
        initial={{
          title: "", slug: "", subtitle: "", description: "", status: "draft", categoryId, collectionLine: "", material: "", origin: "", atelier: "",
          craftHours: "", editionSize: "", careInstructions: "", seoTitle: "", seoDescription: "", qcChecklist: opts.qcTemplates[categoryId] ?? [], collectionIds: [],
        }}
      />
    </div>
  );
}
