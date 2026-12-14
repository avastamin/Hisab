// Turns an entry form's fields into database rows. Shared by the Server Actions (which save them) and the client
// (which shows the entry straight away, marked as saving, while the action runs). amount is computed here for labour
// and sales, so it always matches days × rate / quantity × price.
import { laborEntryAmount, saleEntryAmount } from "@/domain/money";
import { parseWorkDates } from "@/lib/workDates";
import { CASUAL_WORKER } from "@/lib/labour";

export function getTagIds(formData: FormData): string[] {
  return formData.getAll("tagIds").map(String).filter(Boolean);
}

export function hasWorker(formData: FormData): boolean {
  return String(formData.get("workerId") ?? "") !== "";
}

export function expenseRow(formData: FormData) {
  return {
    date: String(formData.get("date")),
    cost_center_id: String(formData.get("costCenterId")),
    category_id: String(formData.get("categoryId")),
    tag_ids: getTagIds(formData),
    amount: Number(formData.get("amount")),
    note: String(formData.get("note") ?? "").trim() || null,
  };
}

// The labour form can list several workers. Each one's workerId / workerLabel / daysWorked / dailyRate / workDates
// fields come in the same order, and each becomes its own labour entry sharing the date, cost center, tag, labels
// and note. A casual worker (workerId "casual") is saved with no worker and an optional name.
export function laborRows(formData: FormData) {
  const field = (name: string) => formData.getAll(name).map(String);
  const [labels, days, rates, workDates] = [field("workerLabel"), field("daysWorked"), field("dailyRate"), field("workDates")];
  return field("workerId").map((workerId, i) => {
    const daysWorked = Number(days[i]);
    const dailyRate = Number(rates[i]);
    const casual = workerId === CASUAL_WORKER;
    return {
      date: String(formData.get("date")),
      cost_center_id: String(formData.get("costCenterId")),
      category_id: String(formData.get("categoryId")),
      tag_ids: getTagIds(formData),
      worker_id: casual ? null : workerId,
      // Only sent for casual workers, so saved workers keep saving on a database without the column yet. A label
      // left on an entry later given a saved worker is ignored.
      ...(casual ? { worker_label: labels[i]?.trim() || null } : {}),
      days_worked: daysWorked,
      daily_rate: dailyRate,
      work_dates: parseWorkDates(workDates[i]),
      amount: laborEntryAmount(daysWorked, dailyRate),
      note: String(formData.get("note") ?? "").trim() || null,
    };
  });
}

/** For updating one labour entry, whose form only ever has one worker. */
export const laborRow = (formData: FormData) => laborRows(formData)[0];

export function saleRow(formData: FormData) {
  const quantity = Number(formData.get("quantity"));
  const unitPrice = Number(formData.get("unitPrice"));
  return {
    date: String(formData.get("date")),
    crop_cycle_id: String(formData.get("cropCycleId")),
    category_id: String(formData.get("categoryId")),
    tag_ids: getTagIds(formData),
    buyer: String(formData.get("buyer") ?? "").trim() || null,
    quantity,
    unit: String(formData.get("unit")),
    unit_price: unitPrice,
    amount: saleEntryAmount(quantity, unitPrice),
    note: String(formData.get("note") ?? "").trim() || null,
  };
}
