import { label, useListsLocale } from "../i18n";
import { Button, Drawer, Input, Text } from "@medusajs/ui";
import { Combobox, Form } from "@medusajs/dashboard/components";
import { useForm } from "react-hook-form";
import { useEffect, useState } from "react";
import { api, ListItem, message, useResource, Variant } from "../lib/client";
import { ErrorState } from "./error-state";

type Values = { variant_id: string; quantity: number };
export function ItemForm({ listId, item, open, onOpenChange, onSaved }: { listId: string; item?: ListItem; open: boolean; onOpenChange: (open: boolean) => void; onSaved: () => void }) {
  useListsLocale();
  const form = useForm<Values>({ defaultValues: { variant_id: "", quantity: 1 } });
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<{ value: string; label: string }>();
  useEffect(() => { if (open) { form.reset({ variant_id: item?.variant_id ?? "", quantity: item?.quantity ?? 1 }); setError(""); setSearch(""); setSelected(undefined); } }, [open, item, form]);
  const resource = useResource<{ variants: Variant[] }>(!open || item ? null : `/admin/product-variants?limit=20&fields=id,title,sku,product.id,product.title,product.thumbnail&q=${encodeURIComponent(search)}`);
  const options = resource.data?.variants?.map(variant => ({ value: variant.id, label: `${variant.product?.title ?? label("Product")} · ${variant.title}${variant.sku ? ` · ${variant.sku}` : ""}` })) ?? [];
  if (selected && !options.some(option => option.value === selected.value)) options.unshift(selected);
  async function save(values: Values) {
    setError("");
    try {
      await api(item ? `/admin/lists/${listId}/items/${item.id}` : `/admin/lists/${listId}/items`, "POST", item ? { quantity: Number(values.quantity) } : { variant_id: values.variant_id, quantity: Number(values.quantity) });
      onSaved(); onOpenChange(false);
    } catch (error) { setError(message(error)); }
  }
  return <Drawer open={open} onOpenChange={value => { if (!form.formState.isSubmitting) onOpenChange(value); }}><Drawer.Content>
    <Drawer.Header><Drawer.Title>{item ? label("Edit quantity") : label("Add product")}</Drawer.Title><Drawer.Description>{item ? item.variant?.product?.title ?? item.variant_id : label("Choose a product variant for this list.")}</Drawer.Description></Drawer.Header>
    <Form {...form}><form onSubmit={form.handleSubmit(save)} className="flex min-h-0 flex-1 flex-col"><Drawer.Body className="flex flex-col gap-y-6"><ErrorState error={error} />
      {!item && <><Form.Field control={form.control} name="variant_id" rules={{ required: label("Select a product variant") }} render={({ field }) => <Form.Item><Form.Label>{label("Product variant")}</Form.Label><Form.Control><Combobox value={field.value} options={options} onChange={value => { field.onChange(value ?? ""); setSelected(options.find(option => option.value === value)); }} searchValue={search} onSearchValueChange={setSearch} placeholder="Search products or SKU…" /></Form.Control><Form.ErrorMessage /></Form.Item>} /><ErrorState error={resource.error} retry={resource.refresh} /></>}
      <Form.Field control={form.control} name="quantity" rules={{ required: label("Enter a quantity"), min: { value: 1, message: label("Enter at least 1") }, max: { value: 10000, message: label("Enter at most 10000") }, validate: value => Number.isInteger(Number(value)) || label("Enter a whole quantity") }} render={({ field }) => <Form.Item><Form.Label>{label("Quantity")}</Form.Label><Form.Control><Input {...field} type="number" min={1} max={10000} step={1} /></Form.Control><Form.ErrorMessage /></Form.Item>} />
      <Text size="small" className="text-ui-fg-subtle">{label("Prices, availability and purchase rules are checked when the list is added to a cart.")}</Text>
    </Drawer.Body><Drawer.Footer><Button type="button" variant="secondary" disabled={form.formState.isSubmitting} onClick={() => onOpenChange(false)}>{label("Cancel")}</Button><Button type="submit" isLoading={form.formState.isSubmitting}>{label("Save")}</Button></Drawer.Footer></form></Form>
  </Drawer.Content></Drawer>;
}
