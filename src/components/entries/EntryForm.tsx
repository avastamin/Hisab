"use client";

import type { ReactNode } from "react";
import { safeReturnTo } from "@/lib/returnTo";
import type { EntryKind } from "@/lib/pendingEntries";
import { usePendingSaves } from "./PendingSaves";

/**
 * The <form> of the add / edit entry pages. Submitting doesn't wait for the server: the save runs in the
 * background (PendingSaves) and the page goes straight back to `returnTo`, where the entry shows as saving.
 * The browser still checks required fields first, since this runs on the form's submit event.
 */
export function EntryForm({
  kind,
  returnTo,
  className,
  children,
}: {
  kind: EntryKind;
  returnTo?: string;
  className?: string;
  children: ReactNode;
}) {
  const { submit } = usePendingSaves();
  return (
    <form
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        const formData = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
        submit({ kind, mode: "save", formData, returnTo: safeReturnTo(returnTo) });
      }}
    >
      {children}
    </form>
  );
}
