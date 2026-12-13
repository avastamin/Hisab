import { notFound } from "next/navigation";
import { getCategories, getCostCenters, getCropCycles, getLaborEntries, getTags, getWorkers } from "@/lib/data/queries";
import { updateLabor, deleteLabor } from "@/lib/actions/entries";
import { costCenterOptions } from "@/lib/costCenterOptions";
import { safeReturnTo } from "@/lib/returnTo";
import { otherWorkDays } from "@/lib/workDates";
import { Card } from "@/components/Card";
import { PageHeader } from "@/components/PageHeader";
import { LaborForm } from "@/components/entries/EntryForms";
import { ConfirmDeleteButton } from "@/components/ConfirmDeleteButton";

export default async function EditLaborPage({ params, searchParams }: PageProps<"/labor/[id]/edit">) {
  const { id } = await params;
  const returnTo = safeReturnTo((await searchParams).returnTo);
  const [cropCycles, costCenters, categories, tags, workers, laborEntries] = await Promise.all([
    getCropCycles(),
    getCostCenters(),
    getCategories(),
    getTags(),
    getWorkers(),
    getLaborEntries(),
  ]);

  const entry = laborEntries.find((e) => e.id === id);
  if (!entry) notFound();

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      <PageHeader title="Edit Labour" backHref={returnTo} />
      <Card>
        <LaborForm
          action={updateLabor}
          categories={categories.filter((c) => c.kind === "cost")}
          tags={tags}
          costOptions={costCenterOptions(costCenters, cropCycles, entry.costCenterId)}
          workers={workers}
          otherWorkDays={otherWorkDays(laborEntries, entry.id)}
          entry={entry}
          returnTo={returnTo}
          submitLabel="Save Changes"
        />
      </Card>
      <ConfirmDeleteButton action={deleteLabor} id={entry.id} returnTo={returnTo} label="labour entry" />
    </div>
  );
}
