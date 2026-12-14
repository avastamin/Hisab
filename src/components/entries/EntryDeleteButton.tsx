"use client";

import { Trash2 } from "lucide-react";
import { showToast } from "@/components/Toaster";
import { safeReturnTo } from "@/lib/returnTo";
import type { EntryKind } from "@/lib/pendingEntries";
import { usePendingSaves } from "./PendingSaves";

/** Delete on an entry's edit page: asks first, then goes back at once while the delete runs (see PendingSaves). */
export function EntryDeleteButton({
  kind,
  id,
  label,
  returnTo,
}: {
  kind: EntryKind;
  id: string;
  label: string;
  returnTo: string;
}) {
  const { submit } = usePendingSaves();
  return (
    <button
      type="button"
      onClick={() => {
        if (!window.confirm(`Delete this ${label}? This can't be undone.`)) {
          showToast("info", "Nothing was deleted");
          return;
        }
        const formData = new FormData();
        formData.set("id", id);
        submit({ kind, mode: "delete", formData, returnTo: safeReturnTo(returnTo) });
      }}
      className="flex w-full items-center justify-center gap-2 rounded-lg border border-negative px-4 py-3 font-semibold text-negative hover:bg-negative/10"
    >
      <Trash2 size={18} />
      Delete {label}
    </button>
  );
}
