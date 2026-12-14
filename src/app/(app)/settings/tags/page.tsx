import { getTags } from "@/lib/data/queries";
import { addTag, deleteTag } from "@/lib/actions/settings";
import { Card } from "@/components/Card";
import { PageHeader } from "@/components/PageHeader";
import { Field, TextInput, SubmitButton } from "@/components/form/Field";
import { ConfirmDeleteButton } from "@/components/ConfirmDeleteButton";
import { AddForm } from "@/components/form/AddForm";

export default async function TagsPage() {
  const [tags] = await Promise.all([
    getTags(),
  ]);

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
      <PageHeader title="Labels" backHref="/settings" />
      <p className="-mt-2 text-sm text-text-secondary">
        Optional extras you can add to any entry, on top of its tag, e.g. Organic or Wholesale. Reports show spending
        per label.
      </p>

      <Card>
        <AddForm action={addTag} className="flex flex-col gap-3">
          <Field label="Name">
            <TextInput type="text" name="name" required />
          </Field>
          <SubmitButton>Add Label</SubmitButton>
        </AddForm>
      </Card>

      <div className="flex flex-col gap-2">
        {tags.map((t) => (
          <Card key={t.id} className="flex items-center justify-between py-3 has-data-deleting:hidden">
            <p className="font-medium text-text-primary">{t.name}</p>
            <ConfirmDeleteButton action={deleteTag} id={t.id} label="label" message={`Delete the label "${t.name}"? It will no longer show on entries that use it.`} compact />
          </Card>
        ))}
      </div>
    </div>
  );
}
