import { label, useListsLocale } from "../i18n";
import { Button, Drawer, FocusModal, Input, Text } from "@medusajs/ui";
import { Form } from "@medusajs/dashboard/components";
import { NativeProductSelectTable } from "@mantajs/core/admin-product-select";
import { useForm } from "react-hook-form";
import { useEffect, useState } from "react";
import { api, ListItem, message } from "../lib/client";
import { ErrorState } from "./error-state";

type Values = { quantity: number };
export function ItemForm({ listId, existingVariantIds = [], item, open, onOpenChange, onSaved }: { listId: string; existingVariantIds?: string[]; item?: ListItem; open: boolean; onOpenChange: (open: boolean) => void; onSaved: () => void }) {
  useListsLocale();
  const form = useForm<Values>({ defaultValues: { quantity: 1 } });
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (open) { form.reset({ quantity: item?.quantity ?? 1 }); setError(""); setSelectedIds([]); }
  }, [open, item, form]);
  async function addVariants() {
    setError(""); setBusy(true);
    let changed = false;
    try {
      for (const variantId of selectedIds) {
        await api(`/admin/lists/${listId}/items`, "POST", { variant_id: variantId, quantity: 1 });
        changed = true;
        setSelectedIds(previous => previous.filter(id => id !== variantId));
      }
      onOpenChange(false);
    } catch (error) { setError(message(error)); }
    finally { if (changed) onSaved(); setBusy(false); }
  }
  async function save(values: Values) {
    if (!item) return;
    setError("");
    try {
      await api(`/admin/lists/${listId}/items/${item.id}`, "POST", { quantity: Number(values.quantity) });
      onSaved(); onOpenChange(false);
    } catch (error) { setError(message(error)); }
  }
  if (!item) return <FocusModal open={open} onOpenChange={value => { if (!busy) onOpenChange(value); }}>
    <FocusModal.Content>
      <FocusModal.Header><FocusModal.Title>{label("Add product")}</FocusModal.Title><FocusModal.Description className="sr-only">{label("Choose a product variant for this list.")}</FocusModal.Description></FocusModal.Header>
      <FocusModal.Body className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <ErrorState error={error} />
        {open && <NativeProductSelectTable selectedIds={selectedIds} disabledIds={existingVariantIds} onSelectionChange={setSelectedIds} prefix={`list-products-${listId}`} />}
      </FocusModal.Body>
      <FocusModal.Footer><div className="flex w-full items-center justify-between gap-4"><Text size="small" className="text-ui-fg-subtle">{label("Selected variants")}: {selectedIds.length}</Text><div className="flex gap-2"><Button variant="secondary" disabled={busy} onClick={() => onOpenChange(false)}>{label("Cancel")}</Button><Button disabled={!selectedIds.length} isLoading={busy} onClick={addVariants}>{label("Add product")}</Button></div></div></FocusModal.Footer>
    </FocusModal.Content>
  </FocusModal>;
  return <Drawer open={open} onOpenChange={value => { if (!form.formState.isSubmitting) onOpenChange(value); }}><Drawer.Content>
    <Drawer.Header><Drawer.Title>{label("Edit quantity")}</Drawer.Title><Drawer.Description>{item.variant?.product?.title ?? label("Unavailable product")}</Drawer.Description></Drawer.Header>
    <Form {...form}><form onSubmit={form.handleSubmit(save)} className="flex min-h-0 flex-1 flex-col"><Drawer.Body className="flex flex-col gap-y-6"><ErrorState error={error} />
      <Form.Field control={form.control} name="quantity" rules={{ required: label("Enter a quantity"), min: { value: 1, message: label("Enter at least 1") }, max: { value: 10000, message: label("Enter at most 10000") }, validate: value => Number.isInteger(Number(value)) || label("Enter a whole quantity") }} render={({ field }) => <Form.Item><Form.Label>{label("Quantity")}</Form.Label><Form.Control><Input {...field} type="number" min={1} max={10000} step={1} /></Form.Control><Form.ErrorMessage /></Form.Item>} />
      <Text size="small" className="text-ui-fg-subtle">{label("Prices, availability and purchase rules are checked when the list is added to a cart.")}</Text>
    </Drawer.Body><Drawer.Footer><Button type="button" variant="secondary" disabled={form.formState.isSubmitting} onClick={() => onOpenChange(false)}>{label("Cancel")}</Button><Button type="submit" isLoading={form.formState.isSubmitting}>{label("Save")}</Button></Drawer.Footer></form></Form>
  </Drawer.Content></Drawer>;
}
