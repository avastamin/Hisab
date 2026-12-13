import { notFound } from "next/navigation";
import {
  getCostCenters,
  getCropCycles,
  getCrops,
  getExpenseEntries,
  getLaborEntries,
  getSaleEntries,
} from "@/lib/data/queries";
import { updateCropCycle, deleteCropCycle } from "@/lib/actions/entries";
import { Card } from "@/components/Card";
import { PageHeader } from "@/components/PageHeader";
import { CropCycleForm } from "@/components/crops/CropCycleForm";
import { ConfirmDeleteButton } from "@/components/ConfirmDeleteButton";

export default async function EditCropCyclePage({ params }: PageProps<"/crop-cycles/[id]/edit">) {
  const { id } = await params;
  const [crops, cropCycles, costCenters, saleEntries] = await Promise.all([
    getCrops(),
    getCropCycles(),
    getCostCenters(),
    getSaleEntries({ in: [id] }),
  ]);

  const cycle = cropCycles.find((c) => c.id === id);
  if (!cycle) notFound();

  // Deleting the cycle cascades to everything recorded against it, so say how much that is.
  const costCenterId = costCenters.find((c) => c.cropCycleId === cycle.id)?.id;
  const costCenterIds = costCenterId ? [costCenterId] : [];
  const [expenseEntries, laborEntries] = await Promise.all([
    getExpenseEntries({ in: costCenterIds }),
    getLaborEntries({ in: costCenterIds }),
  ]);
  const entryCount =
    expenseEntries.filter((e) => e.costCenterId === costCenterId).length +
    laborEntries.filter((e) => e.costCenterId === costCenterId).length +
    saleEntries.filter((e) => e.cropCycleId === cycle.id).length;
  const message =
    entryCount > 0
      ? `Delete "${cycle.label}" and its ${entryCount} expense, labour and sale entr${entryCount === 1 ? "y" : "ies"}? This can't be undone.`
      : `Delete "${cycle.label}"? This can't be undone.`;

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <PageHeader title="Edit Crop Cycle" backHref={`/crop-cycles/${cycle.id}`} />
      <Card>
        <CropCycleForm action={updateCropCycle} crops={crops} cycle={cycle} submitLabel="Save Changes" />
      </Card>
      <ConfirmDeleteButton action={deleteCropCycle} id={cycle.id} label="crop cycle" message={message} />
    </div>
  );
}
