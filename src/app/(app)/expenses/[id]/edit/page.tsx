import { notFound } from "next/navigation";
import {
  getCategories,
  getCostCenters,
  getCropCycles,
  getExpenseEntries,
  getLaborEntries,
  getTags,
  getWorkers,
} from "@/lib/data/queries";
import { costCenterOptions } from "@/lib/costCenterOptions";
import { safeReturnTo } from "@/lib/returnTo";
import { otherWorkDays } from "@/lib/workDates";
import { Card } from "@/components/Card";
import { PageHeader } from "@/components/PageHeader";
import { ExpenseForm } from "@/components/entries/ExpenseForm";
import { EntryDeleteButton } from "@/components/entries/EntryDeleteButton";

export default async function EditExpensePage({ params, searchParams }: PageProps<"/expenses/[id]/edit">) {
  const { id } = await params;
  const returnTo = safeReturnTo((await searchParams).returnTo);
  const [cropCycles, costCenters, categories, tags, workers, expenseEntries, laborEntries] = await Promise.all([
    getCropCycles(),
    getCostCenters(),
    getCategories(),
    getTags(),
    getWorkers(),
    getExpenseEntries(),
    getLaborEntries(),
  ]);

  const entry = expenseEntries.find((e) => e.id === id);
  if (!entry) notFound();

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4">
      <PageHeader title="Edit Expense" backHref={returnTo} />
      <Card>
        <ExpenseForm
          categories={categories.filter((c) => c.kind === "cost")}
          tags={tags}
          costOptions={costCenterOptions(costCenters, cropCycles, entry.costCenterId)}
          workers={workers}
          otherWorkDays={otherWorkDays(laborEntries)}
          entry={entry}
          returnTo={returnTo}
          submitLabel="Save Changes"
        />
      </Card>
      <EntryDeleteButton kind="expense" id={entry.id} returnTo={returnTo} label="expense" />
    </div>
  );
}
