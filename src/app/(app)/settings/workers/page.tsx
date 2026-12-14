import Link from "next/link";
import { CalendarDays } from "lucide-react";
import { getLaborEntries, getWorkers } from "@/lib/data/queries";
import { addWorker, deleteWorker } from "@/lib/actions/settings";
import { formatMoney } from "@/lib/format";
import { workerColor } from "@/lib/workerColors";
import { WorkerColorPicker } from "@/components/WorkerColorPicker";
import { Card } from "@/components/Card";
import { PageHeader } from "@/components/PageHeader";
import { Field, TextInput, SubmitButton } from "@/components/form/Field";
import { ConfirmDeleteButton } from "@/components/ConfirmDeleteButton";
import { AddForm } from "@/components/form/AddForm";

export default async function WorkersPage() {
  const [workers, laborEntries] = await Promise.all([
    getWorkers(),
    getLaborEntries(),
  ]);
  // The database won't delete a worker who has labour entries, so only offer it for workers who have none.
  const entryCount = (id: string) => laborEntries.filter((e) => e.workerId === id).length;

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <PageHeader title="Workers" backHref="/settings" />

      <Link
        href="/worker-calendar"
        className="flex items-center justify-center gap-2 rounded-lg border border-border bg-surface px-4 py-2.5 text-sm font-semibold text-primary"
      >
        <CalendarDays size={18} /> See who worked when
      </Link>

      <Card>
        <AddForm action={addWorker} className="flex flex-col gap-3">
          <Field label="Name">
            <TextInput type="text" name="name" required />
          </Field>
          <Field label="Default daily rate (optional)">
            <TextInput type="number" name="defaultDailyRate" min="0" step="0.01" inputMode="decimal" />
          </Field>
          <Field label="Phone (optional)">
            <TextInput type="tel" name="phone" />
          </Field>
          <SubmitButton>Add Worker</SubmitButton>
        </AddForm>
      </Card>

      <div className="flex flex-col gap-2">
        {workers.map((w) => (
          <Card key={w.id} className="flex flex-col gap-3 py-3 has-data-deleting:hidden">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span
                  className="h-3.5 w-3.5 shrink-0 rounded-full"
                  style={{ background: workerColor(w) }}
                  aria-hidden
                />
                <div>
                  <p className="font-medium text-text-primary">{w.name}</p>
                  <p className="text-xs text-text-secondary">
                    {w.defaultDailyRate ? `${formatMoney(w.defaultDailyRate)}/day` : "No default rate"}
                    {w.phone ? ` · ${w.phone}` : ""}
                  </p>
                </div>
              </div>
              {entryCount(w.id) === 0 ? (
                <ConfirmDeleteButton
                  action={deleteWorker}
                  id={w.id}
                  label="worker"
                  message={`Delete ${w.name}?`}
                  compact
                />
              ) : (
                <span className="text-xs text-text-secondary">
                  {entryCount(w.id)} labour entr{entryCount(w.id) === 1 ? "y" : "ies"}
                </span>
              )}
            </div>
            <WorkerColorPicker workerId={w.id} workerName={w.name} color={workerColor(w)} />
          </Card>
        ))}
      </div>
    </div>
  );
}
