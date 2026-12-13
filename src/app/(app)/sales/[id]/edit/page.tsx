import { notFound } from "next/navigation";
import { getCategories, getCropCycles, getSaleEntries, getTags } from "@/lib/data/queries";
import { updateSale, deleteSale } from "@/lib/actions/entries";
import { safeReturnTo } from "@/lib/returnTo";
import { openCropCycles } from "@/lib/costCenterOptions";
import { Card } from "@/components/Card";
import { PageHeader } from "@/components/PageHeader";
import { SaleForm } from "@/components/entries/EntryForms";
import { ConfirmDeleteButton } from "@/components/ConfirmDeleteButton";

export default async function EditSalePage({ params, searchParams }: PageProps<"/sales/[id]/edit">) {
  const { id } = await params;
  const returnTo = safeReturnTo((await searchParams).returnTo);
  const [cropCycles, categories, tags, saleEntries] = await Promise.all([
    getCropCycles(),
    getCategories(),
    getTags(),
    getSaleEntries(),
  ]);

  const entry = saleEntries.find((e) => e.id === id);
  if (!entry) notFound();

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <PageHeader title="Edit Sale" backHref={returnTo} />
      <Card>
        <SaleForm
          action={updateSale}
          categories={categories.filter((c) => c.kind === "revenue")}
          tags={tags}
          cropCycles={openCropCycles(cropCycles, entry.cropCycleId)}
          entry={entry}
          returnTo={returnTo}
          submitLabel="Save Changes"
        />
      </Card>
      <ConfirmDeleteButton action={deleteSale} id={entry.id} returnTo={returnTo} label="sale" />
    </div>
  );
}
