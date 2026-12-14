"use client";

import { useOptimistic, type ReactNode } from "react";
import { Loader2 } from "lucide-react";

/**
 * A settings "add" form that responds at once: the fields clear and the new name shows below as "Adding…" while
 * the action runs (useOptimistic), until the refreshed list with the saved item arrives. A failed add just drops
 * the placeholder; the action's toast says why.
 */
export function AddForm({
  action,
  className,
  children,
}: {
  action: (formData: FormData) => Promise<void>;
  className?: string;
  children: ReactNode;
}) {
  const [adding, addPlaceholder] = useOptimistic<string[], string>([], (current, name) => [...current, name]);
  return (
    <>
      <form
        className={className}
        action={async (formData) => {
          addPlaceholder(String(formData.get("name") ?? "").trim());
          await action(formData);
        }}
      >
        {children}
      </form>
      {adding.map((name, i) => (
        <p key={i} role="status" className="mt-3 flex items-center gap-2 text-sm text-text-secondary">
          <Loader2 size={14} className="animate-spin" aria-hidden />
          Adding &ldquo;{name}&rdquo;…
        </p>
      ))}
    </>
  );
}
