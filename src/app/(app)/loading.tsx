"use client";

import { useLoadingSkeleton } from "@/components/entries/PendingSaves";

// Shown inside the app layout (sidebar / bottom bar stay put) while a page's data loads, so a tap responds at once.
// With it, Next.js can also prefetch the layout and this skeleton for links ahead of time.
// It also tells PendingSaves the page is still loading, so a finished save doesn't refresh (and restart) it.
export default function Loading() {
  useLoadingSkeleton();
  const block = "rounded-2xl border border-border bg-surface shadow-sm";
  return (
    <div className="flex animate-pulse flex-col gap-5" aria-busy="true" aria-label="Loading">
      <div className="h-7 w-40 rounded-lg bg-surface-alt" />
      <div className="flex gap-3">
        <div className={`h-20 flex-1 ${block}`} />
        <div className={`h-20 flex-1 ${block}`} />
      </div>
      <div className={`h-48 ${block}`} />
      <div className={`h-32 ${block}`} />
    </div>
  );
}
