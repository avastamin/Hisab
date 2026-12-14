import { describe, expect, it } from "vitest";
import { applyPreviews, previewDelete, previewSave } from "../pendingEntries";
import { mapExpenseEntry } from "../data/mappers";

function form(fields: Record<string, string | string[]>) {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) for (const v of [value].flat()) data.append(name, v);
  return data;
}

const expenseFields = { date: "2026-12-10", costCenterId: "cc1", categoryId: "cat1", amount: "350", note: "fish" };
const saved = (id: string, createdAt: string, amount = 350) =>
  mapExpenseEntry({ id, date: "2026-12-10", cost_center_id: "cc1", category_id: "cat1", amount, created_at: createdAt });
const none = { expenseEntries: [], laborEntries: [], saleEntries: [] };

describe("previewSave", () => {
  it("shows a new expense with a temporary id", () => {
    const p = previewSave("expense", form(expenseFields), "t1");
    expect(p.removeKeys).toEqual([]);
    expect(p.expenseEntries).toHaveLength(1);
    expect(p.expenseEntries[0]).toMatchObject({ id: "pending-t1", amount: 350, costCenterId: "cc1", note: "fish" });
  });

  it("turns an expense with workers into one labour entry per worker, as the action does", () => {
    const p = previewSave(
      "expense",
      form({
        ...expenseFields,
        workerId: ["w1", "casual"],
        workerLabel: ["", "Helper"],
        daysWorked: ["2", "1"],
        dailyRate: ["500", "400"],
        workDates: ["2026-12-09,2026-12-10", ""],
      }),
      "t2",
    );
    expect(p.expenseEntries).toEqual([]);
    expect(p.laborEntries.map((e) => [e.id, e.workerId, e.workerLabel, e.amount])).toEqual([
      ["pending-t2-0", "w1", undefined, 1000],
      ["pending-t2-1", undefined, "Helper", 400],
    ]);
  });

  it("replaces the entry being edited", () => {
    const p = previewSave("sale", form({ id: "s9", date: "2026-12-01", cropCycleId: "c1", categoryId: "r1", quantity: "10", unit: "kg", unitPrice: "25" }), "t3");
    expect(p.removeKeys).toEqual(["sale-s9"]);
    expect(p.saleEntries[0]).toMatchObject({ id: "pending-t3", amount: 250 });
  });
});

describe("applyPreviews", () => {
  const startedAt = Date.parse("2026-12-14T10:00:00Z");

  it("adds pending entries and hides deleted ones", () => {
    const lists = { ...none, expenseEntries: [saved("e1", "2026-11-01T00:00:00Z")] };
    const result = applyPreviews(lists, [
      { preview: previewDelete("expense", "e1"), startedAt },
      { preview: previewSave("expense", form(expenseFields), "t1"), startedAt },
    ]);
    expect(result.expenseEntries.map((e) => e.id)).toEqual(["pending-t1"]);
  });

  it("doesn't show a new entry twice once the server already returns it", () => {
    const lists = { ...none, expenseEntries: [saved("e2", "2026-12-14T10:00:01Z")] };
    const result = applyPreviews(lists, [{ preview: previewSave("expense", form(expenseFields), "t1"), startedAt }]);
    expect(result.expenseEntries.map((e) => e.id)).toEqual(["e2"]);
  });

  it("still shows a new entry when an identical one was saved long before", () => {
    const lists = { ...none, expenseEntries: [saved("old", "2026-12-01T00:00:00Z")] };
    const result = applyPreviews(lists, [{ preview: previewSave("expense", form(expenseFields), "t1"), startedAt }]);
    expect(result.expenseEntries.map((e) => e.id).sort()).toEqual(["old", "pending-t1"]);
  });

  it("shows an edited entry's new version in place of the saved one", () => {
    const lists = { ...none, expenseEntries: [saved("e3", "2026-12-14T10:00:01Z", 100)] };
    const result = applyPreviews(lists, [
      { preview: previewSave("expense", form({ ...expenseFields, id: "e3" }), "t4"), startedAt },
    ]);
    expect(result.expenseEntries.map((e) => [e.id, e.amount])).toEqual([["pending-t4", 350]]);
  });
});
