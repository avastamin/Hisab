"use client";

import { useOptimistic } from "react";
import { updateWorkerColor } from "@/lib/actions/settings";
import { WORKER_COLORS } from "@/lib/workerColors";

/** A worker's calendar colour swatches. The picked one is marked at once (useOptimistic) while the save runs. */
export function WorkerColorPicker({ workerId, workerName, color }: { workerId: string; workerName: string; color: string }) {
  const [shown, setShown] = useOptimistic(color);
  return (
    <form
      action={async (formData) => {
        setShown(String(formData.get("color")));
        await updateWorkerColor(formData);
      }}
      className="flex flex-wrap gap-1.5"
      aria-label={`Calendar colour for ${workerName}`}
    >
      <input type="hidden" name="id" value={workerId} />
      {WORKER_COLORS.map((c) => (
        <button
          key={c.value}
          type="submit"
          name="color"
          value={c.value}
          title={c.name}
          aria-label={c.name}
          aria-pressed={shown === c.value}
          className="h-6 w-6 rounded-full border-2 border-surface ring-offset-1 ring-offset-surface hover:scale-110 aria-pressed:ring-2 aria-pressed:ring-text-primary"
          style={{ background: c.value }}
        />
      ))}
    </form>
  );
}
