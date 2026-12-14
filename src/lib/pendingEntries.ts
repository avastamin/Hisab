// What an entry save or delete will change, worked out on the client from the submitted form so lists and the
// calendar can show it straight away while the Server Action runs. Entries made here carry temporary ids
// ("pending-…") and are only ever displayed, never sent anywhere.
import type { ExpenseEntry, LaborEntry, SaleEntry } from "@/domain/types";
import { mapExpenseEntry, mapLaborEntry, mapSaleEntry } from "@/lib/data/mappers";
import { expenseRow, hasWorker, laborRows, saleRow } from "@/lib/entryRows";

export type EntryKind = "expense" | "labor" | "sale";

export interface EntryPreview {
  /** Keys ("expense-<id>", "labor-<id>", "sale-<id>") of saved entries to hide: the one edited or deleted. */
  removeKeys: string[];
  expenseEntries: ExpenseEntry[];
  laborEntries: LaborEntry[];
  saleEntries: SaleEntry[];
}

export const EMPTY_PREVIEW: EntryPreview = { removeKeys: [], expenseEntries: [], laborEntries: [], saleEntries: [] };

export const entryKey = (kind: EntryKind, id: string) => `${kind}-${id}`;

export const isPendingId = (id: string) => id.startsWith("pending-");

/**
 * The entries an add or edit form will save. An expense form with a worker saves labour entries (one per worker),
 * as the actions do; editing replaces the entry being edited.
 */
export function previewSave(kind: EntryKind, formData: FormData, tempId: string): EntryPreview {
  const editingId = String(formData.get("id") ?? "");
  const base = { created_at: new Date().toISOString() };
  const preview: EntryPreview = {
    removeKeys: editingId ? [entryKey(kind, editingId)] : [],
    expenseEntries: [],
    laborEntries: [],
    saleEntries: [],
  };

  if (kind === "sale") {
    preview.saleEntries = [mapSaleEntry({ ...base, id: `pending-${tempId}`, ...saleRow(formData) })];
  } else if (kind === "labor" || hasWorker(formData)) {
    preview.laborEntries = laborRows(formData).map((row, i) =>
      mapLaborEntry({ ...base, id: `pending-${tempId}-${i}`, ...row }),
    );
  } else {
    preview.expenseEntries = [mapExpenseEntry({ ...base, id: `pending-${tempId}`, ...expenseRow(formData) })];
  }
  return preview;
}

/** Deleting an entry just hides it. */
export function previewDelete(kind: EntryKind, id: string): EntryPreview {
  return { ...EMPTY_PREVIEW, removeKeys: [entryKey(kind, id)] };
}

export interface EntryLists {
  expenseEntries: ExpenseEntry[];
  laborEntries: LaborEntry[];
  saleEntries: SaleEntry[];
}

export interface RunningPreview {
  preview: EntryPreview;
  /** When the save started (ms since epoch). */
  startedAt: number;
}

// Identifies an entry by what it records, to spot a pending entry that the server already returns as saved.
const signature = (e: ExpenseEntry | LaborEntry | SaleEntry) =>
  "cropCycleId" in e
    ? ["sale", e.date, e.amount, e.cropCycleId, e.categoryId, e.quantity].join("|")
    : [e.kind, e.date, e.amount, e.costCenterId, e.categoryId, e.kind === "labor" ? (e.workerId ?? e.workerLabel ?? "") : ""].join("|");

/**
 * Saved entries with the running saves applied: edited and deleted entries hidden, new and edited ones added with
 * their temporary ids. A page can render after the database has the new entry but before the save's own response
 * arrives; a pending entry is then left out if a saved one with the same details was created since the save began,
 * so it never shows twice.
 */
export function applyPreviews(saved: EntryLists, running: RunningPreview[]): EntryLists {
  if (running.length === 0) return saved;
  const removed = new Set(running.flatMap((r) => r.preview.removeKeys));
  const keep = <T extends { id: string }>(kind: EntryKind, list: T[]) => list.filter((e) => !removed.has(entryKey(kind, e.id)));
  const base = {
    expenseEntries: keep("expense", saved.expenseEntries),
    laborEntries: keep("labor", saved.laborEntries),
    saleEntries: keep("sale", saved.saleEntries),
  };

  // A saved twin must be created after the save began; a minute's allowance covers clock differences.
  const twins = (startedAt: number) =>
    new Set(
      [...base.expenseEntries, ...base.laborEntries, ...base.saleEntries]
        .filter((e) => Date.parse(e.createdAt) >= startedAt - 60_000)
        .map(signature),
    );
  const fresh = running.map(({ preview, startedAt }) => {
    const already = twins(startedAt);
    // An edited entry's saved version keeps its id, so it's hidden above and never counts as a twin.
    const isNew = (e: ExpenseEntry | LaborEntry | SaleEntry) => !already.has(signature(e));
    return {
      expenseEntries: preview.expenseEntries.filter(isNew),
      laborEntries: preview.laborEntries.filter(isNew),
      saleEntries: preview.saleEntries.filter(isNew),
    };
  });

  const byDateDesc = <T extends { date: string }>(list: T[]) => [...list].sort((a, b) => b.date.localeCompare(a.date));
  return {
    expenseEntries: byDateDesc([...base.expenseEntries, ...fresh.flatMap((f) => f.expenseEntries)]),
    laborEntries: byDateDesc([...base.laborEntries, ...fresh.flatMap((f) => f.laborEntries)]),
    saleEntries: byDateDesc([...base.saleEntries, ...fresh.flatMap((f) => f.saleEntries)]),
  };
}
