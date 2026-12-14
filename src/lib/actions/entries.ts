"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { requireUser } from "./session";
import { flash } from "@/lib/flash";
import { friendlyDbError } from "@/lib/dbErrors";
import { expenseRow, hasWorker, laborRow, laborRows, saleRow } from "@/lib/entryRows";

/** Flashes a friendly error and returns true when a Supabase call failed, so callers can `if (await failed(...)) return;`. */
async function failed(error: { code?: string; message: string } | null, what: string): Promise<boolean> {
  if (!error) return false;
  await flash("error", friendlyDbError(error, what));
  return true;
}

type Supabase = Awaited<ReturnType<typeof createClient>>;

/**
 * Nothing new can be logged to a closed crop cycle. Returns true (after flashing why) when the form points at one.
 * When editing, `existing` names the entry's table and id: an entry that already sits on a closed cycle can still be
 * edited in place, it just can't be moved onto one.
 */
async function targetsClosedCrop(
  supabase: Supabase,
  formData: FormData,
  kind: "cost" | "sale",
  existing?: { table: string; id: string },
): Promise<boolean> {
  const column = kind === "sale" ? "crop_cycle_id" : "cost_center_id";
  const target = String(formData.get(kind === "sale" ? "cropCycleId" : "costCenterId") ?? "");
  if (!target) return false;

  // Both lookups run at once. A cost center's crop cycle comes embedded in the same query (one round trip, not two).
  const [current, cycle] = await Promise.all([
    existing ? supabase.from(existing.table).select(column).eq("id", existing.id).maybeSingle() : null,
    kind === "sale"
      ? supabase.from("crop_cycles").select("status, label").eq("id", target).maybeSingle().then((r) => r.data)
      : supabase
          .from("cost_centers")
          .select("crop_cycles(status, label)")
          .eq("id", target)
          .maybeSingle()
          .then((r) => (r.data?.crop_cycles ?? null) as { status: string; label: string } | null),
  ]);

  if (current?.data && (current.data as Record<string, unknown>)[column] === target) return false;
  if (cycle?.status !== "closed") return false;
  await flash("error", `${cycle.label} is closed. Reopen it to add expenses, labour or sales.`);
  return true;
}

/**
 * What an entry action tells the page that called it. The entry forms don't wait for it: they go back to where
 * they were opened from straight away and show the entry as saving (see components/entries/PendingSaves.tsx). The
 * toast, good or bad, comes through flash() as before. `ok: false` means nothing was saved.
 */
export type SaveResult = { ok: boolean };

const NOT_SAVED: SaveResult = { ok: false };

/**
 * No revalidatePath here, on purpose. These actions are only run by PendingSaves, which refreshes the page itself
 * once the save is done (router.refresh() also clears the router's caches, as revalidatePath would). Revalidating
 * from the action makes Next cancel the page the form just went back to while it's still loading, and load it again
 * only after the save, which hid the "Saving…" entry and made saving feel twice as slow.
 */
function saved(): SaveResult {
  return { ok: true };
}

const labourSaved = (count: number) => (count === 1 ? "Labour entry saved" : `${count} labour entries saved`);

async function insertLabour(supabase: Supabase, userId: string, formData: FormData): Promise<number | null> {
  const rows = laborRows(formData).map((row) => ({ user_id: userId, ...row }));
  const { error } = await supabase.from("labor_entries").insert(rows);
  if (await failed(error, "save the labour entry")) return null;
  return rows.length;
}

export async function addExpense(formData: FormData): Promise<SaveResult> {
  const { supabase, user } = await requireUser();
  if (await targetsClosedCrop(supabase, formData, "cost")) return NOT_SAVED;

  // Picking the Labour tag on the expense form adds a worker, which makes it a labour entry.
  if (hasWorker(formData)) {
    const count = await insertLabour(supabase, user.id, formData);
    if (count === null) return NOT_SAVED;
    await flash("success", labourSaved(count));
  } else {
    const { error } = await supabase.from("expense_entries").insert({ user_id: user.id, ...expenseRow(formData) });
    if (await failed(error, "save the expense")) return NOT_SAVED;
    await flash("success", "Expense saved");
  }
  return saved();
}

export async function addLabor(formData: FormData): Promise<SaveResult> {
  const { supabase, user } = await requireUser();
  if (await targetsClosedCrop(supabase, formData, "cost")) return NOT_SAVED;
  const count = await insertLabour(supabase, user.id, formData);
  if (count === null) return NOT_SAVED;
  await flash("success", labourSaved(count));
  return saved();
}

export async function addSale(formData: FormData): Promise<SaveResult> {
  const { supabase, user } = await requireUser();
  if (await targetsClosedCrop(supabase, formData, "sale")) return NOT_SAVED;
  const { error } = await supabase.from("sale_entries").insert({ user_id: user.id, ...saleRow(formData) });
  if (await failed(error, "save the sale")) return NOT_SAVED;
  await flash("success", "Sale saved");
  return saved();
}

const ENTRY_KINDS = {
  expense: { table: "expense_entries", row: expenseRow, label: "Expense" },
  labor: { table: "labor_entries", row: laborRow, label: "Labour entry" },
  sale: { table: "sale_entries", row: saleRow, label: "Sale" },
} as const;

type EntryKind = keyof typeof ENTRY_KINDS;

// RLS limits update/delete to the signed-in user's own rows, so an id belonging to someone else matches nothing.
async function updateEntry(kind: EntryKind, formData: FormData): Promise<SaveResult> {
  const { supabase } = await requireUser();
  const { table, row, label } = ENTRY_KINDS[kind];
  const existing = { table, id: String(formData.get("id")) };
  if (await targetsClosedCrop(supabase, formData, kind === "sale" ? "sale" : "cost", existing)) return NOT_SAVED;
  const { error } = await supabase.from(table).update(row(formData)).eq("id", String(formData.get("id")));
  if (await failed(error, `update the ${label.toLowerCase()}`)) return NOT_SAVED;
  await flash("success", `${label} updated`);
  return saved();
}

async function deleteEntry(kind: EntryKind, formData: FormData): Promise<SaveResult> {
  const { supabase } = await requireUser();
  const { table, label } = ENTRY_KINDS[kind];
  const { error } = await supabase.from(table).delete().eq("id", String(formData.get("id")));
  if (await failed(error, `delete the ${label.toLowerCase()}`)) return NOT_SAVED;
  await flash("success", `${label} deleted`);
  return saved();
}

export async function updateExpense(formData: FormData): Promise<SaveResult> {
  if (!hasWorker(formData)) return updateEntry("expense", formData);

  // A worker was added to a Labour expense: move it to labor_entries (one per worker). Insert first, so a failed
  // delete can only leave a duplicate to remove by hand, never lose the entry.
  const { supabase, user } = await requireUser();
  const existing = { table: "expense_entries", id: String(formData.get("id")) };
  if (await targetsClosedCrop(supabase, formData, "cost", existing)) return NOT_SAVED;
  if ((await insertLabour(supabase, user.id, formData)) === null) return NOT_SAVED;
  const { error: deleteError } = await supabase.from("expense_entries").delete().eq("id", String(formData.get("id")));
  if (deleteError) {
    await flash("warning", "Saved as a labour entry, but the old expense couldn't be removed. Delete it by hand.");
    return saved();
  }
  await flash("info", "Saved as a labour entry with its worker");
  return saved();
}

export async function updateLabor(formData: FormData): Promise<SaveResult> {
  return updateEntry("labor", formData);
}

export async function updateSale(formData: FormData): Promise<SaveResult> {
  return updateEntry("sale", formData);
}

export async function deleteExpense(formData: FormData): Promise<SaveResult> {
  return deleteEntry("expense", formData);
}

export async function deleteLabor(formData: FormData): Promise<SaveResult> {
  return deleteEntry("labor", formData);
}

export async function deleteSale(formData: FormData): Promise<SaveResult> {
  return deleteEntry("sale", formData);
}

function cropCycleRow(formData: FormData) {
  const expectedYieldRaw = String(formData.get("expectedYield") ?? "").trim();
  return {
    crop_id: String(formData.get("cropId")),
    label: String(formData.get("label")).trim(),
    plot_or_area: String(formData.get("plotOrArea") ?? "").trim() || null,
    start_date: String(formData.get("startDate")),
    planned_harvest_date: String(formData.get("plannedHarvestDate") ?? "").trim() || null,
    expected_yield: expectedYieldRaw ? Number(expectedYieldRaw) : null,
    yield_unit: String(formData.get("yieldUnit") ?? "").trim() || null,
  };
}

export async function addCropCycle(formData: FormData) {
  const { supabase, user } = await requireUser();
  const row = cropCycleRow(formData);

  const { data: cycle, error } = await supabase
    .from("crop_cycles")
    .insert({ user_id: user.id, status: "planned", ...row })
    .select("id")
    .single();
  if (await failed(error, "create the crop cycle")) return;

  // Entries are booked against a cost center, so every cycle gets one carrying its label.
  const { error: costCenterError } = await supabase.from("cost_centers").insert({
    user_id: user.id,
    type: "crop_cycle",
    crop_cycle_id: cycle!.id,
    name: row.label,
  });
  if (costCenterError) {
    await supabase.from("crop_cycles").delete().eq("id", cycle!.id);
    await failed(costCenterError, "create the crop cycle");
    return;
  }

  await flash("success", `Crop cycle "${row.label}" created`);
  revalidatePath("/", "layout");
  redirect(`/crop-cycles/${cycle!.id}`);
}

const STATUS_LABEL: Record<string, string> = { planned: "Planned", growing: "Growing", harvested: "Harvested", closed: "Closed" };

export async function updateCropCycleStatus(formData: FormData) {
  const { supabase } = await requireUser();
  const id = String(formData.get("id"));
  const status = String(formData.get("status"));
  const closedDate = status === "closed" ? new Date().toISOString().slice(0, 10) : null;

  const { error } = await supabase.from("crop_cycles").update({ status, closed_date: closedDate }).eq("id", id);
  if (await failed(error, "change the status")) return;

  await flash("info", `Status changed to ${STATUS_LABEL[status] ?? status}`);
  revalidatePath("/", "layout");
}

export async function updateCropCycle(formData: FormData) {
  const { supabase } = await requireUser();
  const id = String(formData.get("id"));
  const row = cropCycleRow(formData);
  const { error } = await supabase.from("crop_cycles").update(row).eq("id", id);
  if (await failed(error, "save the crop cycle")) return;

  // The cycle's cost center carries its label as its display name (e.g. in "What is this for?").
  const { error: costCenterError } = await supabase.from("cost_centers").update({ name: row.label }).eq("crop_cycle_id", id);
  if (await failed(costCenterError, "rename the crop cycle everywhere")) return;

  await flash("success", "Crop cycle updated");
  revalidatePath("/", "layout");
  redirect(`/crop-cycles/${id}`);
}

/** Deletes the cycle and, through the database's cascades, its cost center, expenses, labour and sales. */
export async function deleteCropCycle(formData: FormData) {
  const { supabase } = await requireUser();
  const { error } = await supabase.from("crop_cycles").delete().eq("id", String(formData.get("id")));
  if (await failed(error, "delete the crop cycle")) return;

  await flash("success", "Crop cycle deleted");
  revalidatePath("/", "layout");
  redirect("/crop-cycles");
}

export async function addCrop(formData: FormData) {
  const { supabase, user } = await requireUser();
  const name = String(formData.get("name") ?? "").trim();
  if (!name) {
    await flash("warning", "Enter a crop name first");
    return;
  }

  // Adding a crop that already exists just selects it, rather than creating a near-duplicate.
  const { data: existing } = await supabase.from("crops").select("id, name").ilike("name", name).limit(1);
  if (existing?.length) {
    await flash("warning", `"${existing[0].name}" is already in your crop list, so it's selected below`);
    redirect(`/new-crop-cycle?cropId=${existing[0].id}`);
  }

  const { data: crop, error } = await supabase.from("crops").insert({ user_id: user.id, name }).select("id").single();
  if (await failed(error, `add "${name}"`)) return;

  await flash("success", `"${name}" added. Set up its crop cycle below.`);
  revalidatePath("/", "layout");
  redirect(`/new-crop-cycle?cropId=${crop!.id}`);
}

export async function renameCrop(formData: FormData) {
  const { supabase } = await requireUser();
  const name = String(formData.get("name") ?? "").trim();
  if (!name) {
    await flash("warning", "The crop name can't be empty");
    return;
  }

  const { error } = await supabase.from("crops").update({ name }).eq("id", String(formData.get("id")));
  if (await failed(error, "rename the crop")) return;

  await flash("success", `Renamed to "${name}"`);
  revalidatePath("/", "layout");
}

/** Only offered for crops with no cycles (deleting a crop would cascade to its cycles and all their entries). */
export async function deleteCrop(formData: FormData) {
  const { supabase } = await requireUser();
  const id = String(formData.get("id"));
  const { count, error: countError } = await supabase
    .from("crop_cycles")
    .select("id", { count: "exact", head: true })
    .eq("crop_id", id);
  if (await failed(countError, "delete the crop")) return;
  if (count) {
    await flash("warning", "This crop still has crop cycles. Delete those first.");
    return;
  }

  const { error } = await supabase.from("crops").delete().eq("id", id);
  if (await failed(error, "delete the crop")) return;

  await flash("success", "Crop deleted");
  revalidatePath("/", "layout");
}
