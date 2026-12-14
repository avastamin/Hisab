"use client";

import { useMemo } from "react";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import { ChevronRight } from "lucide-react";
import type { Category, CostCenter, ExpenseEntry, LaborEntry, SaleEntry, Worker, CropCycle } from "@/domain/types";
import { formatDate, formatMoney } from "@/lib/format";
import { labourName } from "@/lib/labour";
import { isPendingId } from "@/lib/pendingEntries";
import { useEntriesWithPending } from "./PendingSaves";

export interface EntryItem {
  key: string;
  href: string;
  date: string;
  title: string;
  detail?: string;
  amount: number;
  isRevenue: boolean;
  /** Still being saved (see PendingSaves): shown, but not yet editable. */
  pending?: boolean;
}

type EntryItemInput = Parameters<typeof buildEntryItems>[0];

/**
 * Turns expenses, labour and sales into one newest-first list of rows that link to their edit pages.
 * `returnTo` is where the edit page goes back to after saving or deleting. With `showWhere`, each row also says
 * what it was for (cost center / crop cycle), for lists that mix several of them.
 */
export function buildEntryItems({
  expenseEntries,
  laborEntries,
  saleEntries,
  categories,
  workers,
  costCenters,
  cropCycles,
  returnTo,
  showWhere = false,
}: {
  expenseEntries: ExpenseEntry[];
  laborEntries: LaborEntry[];
  saleEntries: SaleEntry[];
  categories: Category[];
  workers: Worker[];
  costCenters: CostCenter[];
  cropCycles: CropCycle[];
  returnTo: string;
  showWhere?: boolean;
}): EntryItem[] {
  const back = encodeURIComponent(returnTo);
  const categoryName = (id: string) => categories.find((c) => c.id === id)?.name ?? "Uncategorized";
  const centerName = (id: string) => costCenters.find((c) => c.id === id)?.name;
  const cycleName = (id: string) => cropCycles.find((c) => c.id === id)?.label;
  const withWhere = (detail: string | undefined, where: string | undefined) =>
    [showWhere ? where : undefined, detail].filter(Boolean).join(" · ") || undefined;

  return [
    ...expenseEntries.map((e) => ({
      key: `expense-${e.id}`,
      href: `/expenses/${e.id}/edit?returnTo=${back}`,
      date: e.date,
      title: categoryName(e.categoryId),
      detail: withWhere(e.note, centerName(e.costCenterId)),
      amount: e.amount,
      isRevenue: false,
    })),
    ...laborEntries.map((e) => ({
      key: `labor-${e.id}`,
      href: `/labor/${e.id}/edit?returnTo=${back}`,
      date: e.date,
      title: `${labourName(e, workers)} · ${categoryName(e.categoryId)}`,
      detail: withWhere(
        `${e.daysWorked} day${e.daysWorked === 1 ? "" : "s"} × ${formatMoney(e.dailyRate)}`,
        centerName(e.costCenterId),
      ),
      amount: e.amount,
      isRevenue: false,
    })),
    ...saleEntries.map((e) => ({
      key: `sale-${e.id}`,
      href: `/sales/${e.id}/edit?returnTo=${back}`,
      date: e.date,
      title: e.buyer ? `Sale · ${e.buyer}` : "Sale",
      detail: withWhere(`${e.quantity} ${e.unit} × ${formatMoney(e.unitPrice)}`, cycleName(e.cropCycleId)),
      amount: e.amount,
      isRevenue: true,
    })),
  ]
    .map((item) => (isPendingId(item.key.slice(item.key.indexOf("-") + 1)) ? { ...item, pending: true } : item))
    .sort((a, b) => b.date.localeCompare(a.date));
}

/** Which entries belong in a list, so a save running elsewhere only shows up in the lists it belongs to. */
export interface EntryScope {
  /** Expenses and labour booked to these cost centers, and sales of these crop cycles. */
  costCenterIds?: string[];
  cropCycleIds?: string[];
  /** "YYYY-MM": only entries dated in this month. */
  month?: string;
}

/**
 * The entries of a crop cycle or a month, newest first, each linking to its edit page. Saves still running show at
 * once (dimmed, "Saving…"), and deleted entries go at once.
 */
export function EntryList({
  data,
  scope,
  emptyText,
}: {
  data: EntryItemInput;
  scope: EntryScope;
  emptyText: string;
}) {
  const withPending = useEntriesWithPending(data);
  const entries = useMemo(() => {
    const inMonth = (e: { date: string }) => !scope.month || e.date.startsWith(scope.month);
    // Saved entries arrive already scoped by the page; pending ones are checked here.
    const fits = (e: { id: string; date: string }, id: string, ids?: string[]) =>
      !isPendingId(e.id) || (inMonth(e) && (!ids || ids.includes(id)));
    return buildEntryItems({
      ...data,
      expenseEntries: withPending.expenseEntries.filter((e) => fits(e, e.costCenterId, scope.costCenterIds)),
      laborEntries: withPending.laborEntries.filter((e) => fits(e, e.costCenterId, scope.costCenterIds)),
      saleEntries: withPending.saleEntries.filter((e) => fits(e, e.cropCycleId, scope.cropCycleIds)),
    });
  }, [data, scope, withPending]);

  if (entries.length === 0) return <p className="text-sm text-text-secondary">{emptyText}</p>;

  return (
    <>
      <p className="mb-2 text-xs text-text-secondary">Tap an entry to edit or delete it.</p>
      <ul className="divide-y divide-border">
        {entries.map((e) => (
          <li key={e.key}>
            {e.pending ? (
              <div className="flex items-center justify-between gap-3 py-2.5 opacity-60" data-pending>
                <EntryRow entry={e} />
                <Loader2 size={16} className="shrink-0 animate-spin text-text-secondary" aria-label="Saving" />
              </div>
            ) : (
              <Link href={e.href} className="flex items-center justify-between gap-3 py-2.5">
                <EntryRow entry={e} />
                <ChevronRight size={16} className="shrink-0 text-text-secondary" />
              </Link>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

function EntryRow({ entry: e }: { entry: EntryItem }) {
  return (
    <>
      <div className="min-w-0">
        <p className="truncate text-sm font-medium text-text-primary">{e.title}</p>
        <p className="truncate text-xs text-text-secondary">
          {e.pending ? "Saving… · " : ""}
          {formatDate(e.date)}
          {e.detail ? ` · ${e.detail}` : ""}
        </p>
      </div>
      <span className={e.isRevenue ? "ml-auto text-sm font-semibold text-positive" : "ml-auto text-sm font-semibold text-negative"}>
        {e.isRevenue ? "+" : "−"}
        {formatMoney(e.amount)}
      </span>
    </>
  );
}
