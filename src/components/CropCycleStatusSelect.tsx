"use client";

import { useOptimistic } from "react";
import { updateCropCycleStatus } from "@/lib/actions/entries";
import { FormPendingSpinner } from "@/components/form/PendingButton";

const STATUSES = ["planned", "growing", "harvested", "closed"] as const;

// Client Component so the select can submit its form on change; the page itself is a Server Component.
// The new status shows at once (useOptimistic) and stays until the refreshed page arrives with it saved; if the
// save fails, it goes back to the old status along with the error toast.
export function CropCycleStatusSelect({ id, status }: { id: string; status: string }) {
  const [shown, setShown] = useOptimistic(status);

  return (
    <form
      action={async (formData) => {
        setShown(String(formData.get("status")));
        await updateCropCycleStatus(formData);
      }}
      className="mt-3 flex items-center gap-2"
    >
      <input type="hidden" name="id" value={id} />
      <span className="text-sm font-medium text-text-secondary">Status</span>
      <select
        name="status"
        value={shown}
        onChange={(e) => e.currentTarget.form?.requestSubmit()}
        className="rounded-lg border border-border bg-surface px-2 py-1.5 text-sm text-text-primary"
      >
        {STATUSES.map((s) => (
          <option key={s} value={s}>
            {s[0].toUpperCase() + s.slice(1)}
          </option>
        ))}
      </select>
      <FormPendingSpinner />
    </form>
  );
}
