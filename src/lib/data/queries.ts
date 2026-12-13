import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import {
  mapBudgetSettings,
  mapCategory,
  mapCostCenter,
  mapCrop,
  mapCropCycle,
  mapExpenseEntry,
  mapLaborEntry,
  mapSaleEntry,
  mapTag,
  mapWorker,
} from "./mappers";
import type { BudgetSettings } from "@/domain/types";

// One loader per table, so each page asks only for what it shows instead of every table and every entry ever
// recorded. Each is wrapped in React.cache: within one request (a page plus its layout and components, or a Server
// Action's redirect render) the same loader with the same arguments hits Supabase once. RLS scopes every query to
// the signed-in user.

const client = cache(createClient);

/**
 * Narrows an entry loader. start/end are inclusive "YYYY-MM-DD" bounds, either end open. `in` keeps only the entries
 * booked to these crop cycles' money: expenses and labour by their cost center ids, sales by their crop cycle ids.
 */
export type EntryFilter = { start?: string; end?: string; in?: readonly string[] };

function unwrap<T>(result: { data: T[] | null; error: { message: string } | null }): T[] {
  if (result.error) throw new Error(result.error.message);
  return result.data ?? [];
}

export const getCrops = cache(async () =>
  unwrap(await (await client()).from("crops").select("*").order("created_at")).map(mapCrop),
);

export const getCropCycles = cache(async () =>
  unwrap(await (await client()).from("crop_cycles").select("*").order("start_date", { ascending: false })).map(mapCropCycle),
);

export const getCategories = cache(async () =>
  unwrap(await (await client()).from("categories").select("*").order("name")).map(mapCategory),
);

export const getTags = cache(async () => unwrap(await (await client()).from("tags").select("*").order("name")).map(mapTag));

export const getCostCenters = cache(async () =>
  unwrap(await (await client()).from("cost_centers").select("*").order("name")).map(mapCostCenter),
);

export const getWorkers = cache(async () =>
  unwrap(await (await client()).from("workers").select("*").order("name")).map(mapWorker),
);

// Entry loaders are cached on primitive arguments (React.cache compares arguments by identity), so the filter is
// flattened to strings first.
async function entries(table: string, idColumn: string, start: string, end: string, ids: string) {
  if (ids === "") return [];
  let query = (await client()).from(table).select("*");
  if (start) query = query.gte("date", start);
  if (end) query = query.lte("date", end);
  if (ids !== "*") query = query.in(idColumn, ids.split(","));
  return unwrap(await query.order("date", { ascending: false }));
}

const flat = (filter: EntryFilter) =>
  [filter.start ?? "", filter.end ?? "", filter.in ? [...filter.in].sort().join(",") : "*"] as const;

const expenseEntries = cache(async (start: string, end: string, ids: string) =>
  (await entries("expense_entries", "cost_center_id", start, end, ids)).map(mapExpenseEntry),
);
const laborEntries = cache(async (start: string, end: string, ids: string) =>
  (await entries("labor_entries", "cost_center_id", start, end, ids)).map(mapLaborEntry),
);
const saleEntries = cache(async (start: string, end: string, ids: string) =>
  (await entries("sale_entries", "crop_cycle_id", start, end, ids)).map(mapSaleEntry),
);

/** `in` takes cost center ids. */
export const getExpenseEntries = (filter: EntryFilter = {}) => expenseEntries(...flat(filter));
/** `in` takes cost center ids. */
export const getLaborEntries = (filter: EntryFilter = {}) => laborEntries(...flat(filter));
/** `in` takes crop cycle ids. */
export const getSaleEntries = (filter: EntryFilter = {}) => saleEntries(...flat(filter));

const DEFAULT_BUDGET: BudgetSettings = { enabled: false, monthlyAmount: 0 };

export const getBudgetSettings = cache(async (): Promise<BudgetSettings> => {
  const { data, error } = await (await client()).from("budget_settings").select("*").maybeSingle();
  if (error) throw new Error(error.message);
  return data ? mapBudgetSettings(data) : DEFAULT_BUDGET;
});
