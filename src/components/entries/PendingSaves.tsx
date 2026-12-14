"use client";

import { createContext, startTransition, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { AlertTriangle, Loader2, RotateCcw, X } from "lucide-react";
import { showFlashToast } from "@/components/Toaster";
import {
  addExpense,
  addLabor,
  addSale,
  deleteExpense,
  deleteLabor,
  deleteSale,
  updateExpense,
  updateLabor,
  updateSale,
} from "@/lib/actions/entries";
import {
  applyPreviews,
  previewDelete,
  previewSave,
  type EntryKind,
  type EntryLists,
  type EntryPreview,
  type RunningPreview,
} from "@/lib/pendingEntries";

type EntryAction = (formData: FormData) => Promise<{ ok: boolean }>;

// Imported here, in the app layout, rather than passed in by each form page: a save can outlive its form (and be
// tried again from another page), and Next only runs a Server Action on pages whose code references it.
const ACTIONS: Record<EntryKind, Record<"add" | "update" | "delete", EntryAction>> = {
  expense: { add: addExpense, update: updateExpense, delete: deleteExpense },
  labor: { add: addLabor, update: updateLabor, delete: deleteLabor },
  sale: { add: addSale, update: updateSale, delete: deleteSale },
};

interface PendingSave {
  id: string;
  /** "Saving expense…" and the like, shown in the status strip. */
  label: string;
  status: "saving" | "failed";
  preview: EntryPreview;
  startedAt: number;
  action: EntryAction;
  formData: FormData;
}

interface PendingSavesValue {
  /** Runs an entry's add / update / delete in the background, going to `returnTo` (if given) straight away. */
  submit: (options: {
    kind: EntryKind;
    /** "save" adds, or updates when the form carries the entry's id. */
    mode: "save" | "delete";
    formData: FormData;
    returnTo?: string;
  }) => void;
  running: RunningPreview[];
}

const PendingSavesContext = createContext<PendingSavesValue | null>(null);

// A refresh started while a page is still streaming in makes Next abort that page and load it again, so the page a
// form went back to (with its "Saving…" entry) wouldn't show until the refresh was done. The app's loading skeleton
// is on screen exactly while a page's data is on its way, so it reports in here, and refreshes wait for it to go.
// `navigating` covers the moment between going back and the page (or its skeleton) first showing.
let skeletons = 0;
let navigating = false;
let whenLoaded: (() => void)[] = [];

function flushIfLoaded() {
  if (skeletons > 0 || navigating) return;
  const callbacks = whenLoaded;
  whenLoaded = [];
  // After this commit, so the loaded page is in place before the refresh starts.
  setTimeout(() => callbacks.forEach((c) => c()));
}

function afterPageLoads(callback: () => void) {
  if (skeletons === 0 && !navigating) return callback();
  whenLoaded.push(callback);
  // Never hold a refresh back for long, whatever happens to the skeleton.
  setTimeout(() => {
    if (whenLoaded.includes(callback)) {
      whenLoaded = whenLoaded.filter((c) => c !== callback);
      callback();
    }
  }, 3000);
}

/** Used by app/(app)/loading.tsx: marks a page as still loading for as long as the skeleton is shown. */
export function useLoadingSkeleton() {
  useEffect(() => {
    skeletons++;
    return () => {
      skeletons--;
      flushIfLoaded();
    };
  }, []);
}

const NOUN: Record<EntryKind, string> = { expense: "expense", labor: "labour entry", sale: "sale" };

/**
 * Makes saving entries feel instant. An entry form hands its data here and the page goes back to where it was
 * opened from at once, instead of waiting for the server. Lists and the calendar show the entry straight away,
 * marked as saving (see useEntriesWithPending), and the strip at the top says a save is running.
 *
 * When the save finishes, the page refreshes and the placeholder is swapped for the saved entry in the same render.
 * If it fails, nothing was saved: the placeholder goes, the strip offers to try again with exactly what was typed
 * (kept here) or to discard it, and the action's own error toast says why.
 *
 * Kept as plain state rather than useOptimistic: the save outlives the form page it started on, and React holds
 * every transition (including the navigation back) until a pending async transition finishes, which would undo the
 * point. Same-page changes elsewhere (settings, crop status) use useOptimistic.
 */
export function PendingSavesProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [saves, setSaves] = useState<PendingSave[]>([]);
  const nextId = useRef(0);

  // The new page (or its skeleton) is on screen once the URL has changed.
  const pathname = usePathname();
  const searchParams = useSearchParams();
  useEffect(() => {
    navigating = false;
    flushIfLoaded();
  }, [pathname, searchParams]);

  const run = useCallback(
    (save: PendingSave, returnTo?: string) => {
      // The action is sent first; navigating then leaves it running, and Next refreshes the new page once it's done.
      const result = save.action(save.formData);
      if (returnTo && returnTo !== `${window.location.pathname}${window.location.search}`) {
        navigating = true;
        router.push(returnTo);
      }
      result.then(
        ({ ok }) => {
          // The action's toast (saved, or why not) arrives with its response.
          showFlashToast();
          if (ok) {
            // Fresh data and the placeholder's removal land in one render, so the entry never blinks.
            afterPageLoads(() =>
              startTransition(() => {
                router.refresh();
                setSaves((all) => all.filter((s) => s.id !== save.id));
              }),
            );
          } else {
            setSaves((all) => all.map((s) => (s.id === save.id ? { ...s, status: "failed" } : s)));
          }
        },
        () => setSaves((all) => all.map((s) => (s.id === save.id ? { ...s, status: "failed" } : s))),
      );
    },
    [router],
  );

  const submit = useCallback<PendingSavesValue["submit"]>(
    ({ kind, mode, formData, returnTo }) => {
      const action = ACTIONS[kind][mode === "delete" ? "delete" : formData.get("id") ? "update" : "add"];
      const id = `${Date.now().toString(36)}-${nextId.current++}`;
      const save: PendingSave = {
        id,
        label: mode === "delete" ? `Deleting ${NOUN[kind]}` : `Saving ${NOUN[kind]}`,
        status: "saving",
        preview: mode === "delete" ? previewDelete(kind, String(formData.get("id"))) : previewSave(kind, formData, id),
        startedAt: Date.now(),
        action,
        formData,
      };
      setSaves((all) => [...all, save]);
      run(save, returnTo);
    },
    [run],
  );

  const retry = useCallback(
    (save: PendingSave) => {
      const again = { ...save, status: "saving" as const, startedAt: Date.now() };
      setSaves((all) => all.map((s) => (s.id === save.id ? again : s)));
      run(again);
    },
    [run],
  );
  const discard = useCallback((id: string) => setSaves((all) => all.filter((s) => s.id !== id)), []);

  const running = useMemo(
    () => saves.filter((s) => s.status === "saving").map(({ preview, startedAt }) => ({ preview, startedAt })),
    [saves],
  );
  const value = useMemo(() => ({ submit, running }), [submit, running]);

  return (
    <PendingSavesContext.Provider value={value}>
      {children}
      {saves.length > 0 ? (
        <div className="pointer-events-none fixed inset-x-0 top-3 z-50 mx-auto flex w-full max-w-md flex-col items-center gap-2 px-4">
          {saves.map((s) =>
            s.status === "saving" ? (
              <p
                key={s.id}
                role="status"
                data-pending-save
                className="flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1.5 text-xs font-medium text-text-secondary shadow-sm"
              >
                <Loader2 size={14} className="animate-spin" aria-hidden />
                {s.label}…
              </p>
            ) : (
              <div
                key={s.id}
                role="alert"
                data-failed-save
                className="pointer-events-auto flex w-full items-center gap-2 rounded-xl border border-negative bg-surface px-3 py-2 text-sm shadow-lg"
              >
                <AlertTriangle size={18} className="shrink-0 text-negative" aria-hidden />
                <p className="flex-1 text-text-primary">
                  {s.label.replace(/^Saving/, "Couldn't save").replace(/^Deleting/, "Couldn't delete")}. Nothing was changed.
                </p>
                <button
                  type="button"
                  onClick={() => retry(s)}
                  className="flex shrink-0 items-center gap-1 rounded-lg bg-primary px-2.5 py-1.5 text-xs font-semibold text-primary-text"
                >
                  <RotateCcw size={14} aria-hidden /> Try again
                </button>
                <button type="button" onClick={() => discard(s.id)} aria-label="Discard" className="shrink-0 p-1 text-text-secondary">
                  <X size={16} />
                </button>
              </div>
            ),
          )}
        </div>
      ) : null}
    </PendingSavesContext.Provider>
  );
}

export function usePendingSaves(): PendingSavesValue {
  const value = useContext(PendingSavesContext);
  if (!value) throw new Error("usePendingSaves must be used inside <PendingSavesProvider>");
  return value;
}

/** Saved entries with any running saves applied (see applyPreviews). Pending entries have ids starting "pending-". */
export function useEntriesWithPending(saved: EntryLists): EntryLists {
  const { running } = usePendingSaves();
  return useMemo(() => applyPreviews(saved, running), [saved, running]);
}
