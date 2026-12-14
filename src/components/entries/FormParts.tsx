import type { Category, Tag } from "@/domain/types";
import { Field, Select } from "@/components/form/Field";
import { CATEGORY_GROUPS } from "@/domain/categoryGroups";

// Building blocks shared by the entry forms (Add and Edit pages). No hooks here, so they work in both the
// Server Component forms and the client-side ExpenseForm.

// No action prop: the entry forms hand their data to PendingSaves, which picks the add or update action.
export interface CommonProps {
  categories: Category[];
  tags: Tag[];
  submitLabel: string;
  returnTo?: string;
}

export function HiddenFields({ id, returnTo }: { id?: string; returnTo?: string }) {
  return (
    <>
      {id ? <input type="hidden" name="id" value={id} /> : null}
      {returnTo ? <input type="hidden" name="returnTo" value={returnTo} /> : null}
    </>
  );
}

export function ChooseSelect({
  name,
  defaultValue,
  options,
  onChange,
}: {
  name: string;
  defaultValue?: string;
  options: { id: string; label: string; optgroup?: string }[];
  onChange?: (value: string) => void;
}) {
  // Options carrying an `optgroup` are shown under that heading, in the order the groups first appear.
  const groups = [...new Set(options.map((o) => o.optgroup))];
  const render = (list: typeof options) =>
    list.map((o) => (
      <option key={o.id} value={o.id}>
        {o.label}
      </option>
    ));

  return (
    <Select name={name} required defaultValue={defaultValue ?? ""} onChange={onChange ? (e) => onChange(e.target.value) : undefined}>
      <option value="" disabled>
        Choose…
      </option>
      {groups.length === 1 && groups[0] === undefined
        ? render(options)
        : groups.map((g) => (
            <optgroup key={g ?? ""} label={g ?? ""}>
              {render(options.filter((o) => o.optgroup === g))}
            </optgroup>
          ))}
    </Select>
  );
}

export function TagPicker({ tags, selected = [] }: { tags: Tag[]; selected?: string[] }) {
  if (tags.length === 0) return null;
  return (
    <Field label="Labels (optional)">
      <div className="flex flex-wrap gap-2">
        {tags.map((t) => (
          <label
            key={t.id}
            className="flex items-center gap-1.5 rounded-full border border-border bg-surface-alt px-3 py-1.5 text-sm text-text-primary"
          >
            <input
              type="checkbox"
              name="tagIds"
              value={t.id}
              defaultChecked={selected.includes(t.id)}
              className="accent-[var(--primary)]"
            />
            {t.name}
          </label>
        ))}
      </div>
    </Field>
  );
}

export const categoryOptions = (categories: Category[]) => categories.map((c) => ({ id: c.id, label: c.name }));

/** Cost tags grouped under their category (Agro / Household / Other), for selects that list every tag at once. */
export const groupedTagOptions = (categories: Category[]) =>
  CATEGORY_GROUPS.flatMap(({ id, label }) =>
    categories.filter((c) => c.group === id).map((c) => ({ id: c.id, label: c.name, optgroup: label })),
  );
