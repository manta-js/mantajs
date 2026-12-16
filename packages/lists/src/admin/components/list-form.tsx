import { label, useListsLocale } from "../i18n";
import { Button, Drawer, Input, Select, Text, Switch } from "@medusajs/ui";
import { Combobox, Form } from "@medusajs/dashboard/components";
import { useForm } from "react-hook-form";
import { useEffect, useState } from "react";
import { api, message, SavedList } from "../lib/client";
import { useOwnerDirectory } from "../lib/use-owner-directory";
import { ErrorState } from "./error-state";

type Values = { title: string; scope: "personal" | "company" | "template"; owner: string; published: boolean };
export function ListForm({ list, fixedScope, open, onOpenChange, onSaved }: { list?: SavedList; fixedScope?: Values["scope"]; open: boolean; onOpenChange: (open: boolean) => void; onSaved: (list: SavedList) => void }) {
  useListsLocale();
  const form = useForm<Values>({ defaultValues: { title: "", scope: "template", owner: "", published: false } });
  const [error, setError] = useState("");
  const scope = form.watch("scope");
  const owners = useOwnerDirectory({ scope: scope === "company" ? "company" : "personal", value: form.watch("owner"), enabled: open && !list && scope !== "template" });
  const { search, setSearch, options } = owners;
  useEffect(() => {
    if (open) { form.reset({ title: list?.title ?? "", scope: list?.scope ?? fixedScope ?? "template", owner: list?.company_id ?? list?.customer_id ?? "", published: list?.published ?? false }); setError(""); setSearch(""); }
  }, [open, list, fixedScope, form]);
  async function save(values: Values) {
    setError("");
    try {
      const payload = list ? { title: values.title, ...(list.scope === "template" ? { published: values.published } : {}) } : { title: values.title, scope: values.scope, customer_id: values.scope === "personal" ? values.owner : null, company_id: values.scope === "company" ? values.owner : null, published: values.scope === "template" && values.published };
      const { list: saved } = await api<{ list: SavedList }>(list ? `/admin/lists/${list.id}` : "/admin/lists", "POST", payload);
      onSaved(saved); onOpenChange(false);
    } catch (error) { setError(message(error)); }
  }
  return <Drawer open={open} onOpenChange={value => { if (!form.formState.isSubmitting) onOpenChange(value); }}><Drawer.Content>
    <Drawer.Header><Drawer.Title>{list ? label("Edit list") : label(fixedScope === "template" ? "Create product list" : "Create list")}</Drawer.Title><Drawer.Description>{label("Keep variant references and quantities for future purchases.")}</Drawer.Description></Drawer.Header>
    <Form {...form}><form onSubmit={form.handleSubmit(save)} className="flex min-h-0 flex-1 flex-col">
      <Drawer.Body className="flex flex-col gap-y-6"><ErrorState error={error} />
        <Form.Field control={form.control} name="title" rules={{ required: label("Enter a title"), maxLength: 200, validate: value => Boolean(value.trim()) || label("Enter a title") }} render={({ field }) => <Form.Item><Form.Label>{label("Title")}</Form.Label><Form.Control><Input {...field} maxLength={200} /></Form.Control><Form.ErrorMessage /></Form.Item>} />
        {!list && !fixedScope && <Form.Field control={form.control} name="scope" render={({ field }) => <Form.Item><Form.Label>{label("Type")}</Form.Label><Form.Control><Select value={field.value} onValueChange={value => { field.onChange(value); form.setValue("owner", ""); setSearch(""); }}><Select.Trigger><Select.Value /></Select.Trigger><Select.Content><Select.Item value="template">{label("Merchant template")}</Select.Item><Select.Item value="personal">{label("Personal list")}</Select.Item><Select.Item value="company">{label("Company wishlist")}</Select.Item></Select.Content></Select></Form.Control></Form.Item>} />}
        {!list && scope !== "template" && <><Form.Field control={form.control} name="owner" rules={{ required: label(scope === "company" ? label("Select a company") : label("Select a customer")) }} render={({ field }) => <Form.Item><Form.Label>{scope === "company" ? label("Company") : label("Customer")}</Form.Label><Form.Control><Combobox value={field.value} onChange={value => { field.onChange(value ?? ""); owners.remember(value); }} options={options} isFetchingNextPage={owners.loading} fetchNextPage={owners.fetchNextPage} searchValue={search} onSearchValueChange={setSearch} placeholder={field.value ? undefined : label(scope === "company" ? "Search companies…" : "Search customers…")} /></Form.Control><Form.ErrorMessage /></Form.Item>} /><ErrorState error={owners.error} retry={owners.refresh} /></>}
        {scope === "template" && <Form.Field control={form.control} name="published" render={({ field }) => <Form.Item><div className="flex items-center justify-between"><Form.Label>{label("Publish product list")}</Form.Label><Form.Control><Switch checked={field.value} onCheckedChange={field.onChange} /></Form.Control></div></Form.Item>} />}
        <Text size="small" className="text-ui-fg-subtle">{label("Lists do not fix prices or reserve stock. Publishing makes a product list available to business customers.")}</Text>
      </Drawer.Body><Drawer.Footer><Button type="button" variant="secondary" disabled={form.formState.isSubmitting} onClick={() => onOpenChange(false)}>{label("Cancel")}</Button><Button type="submit" isLoading={form.formState.isSubmitting}>{label("Save")}</Button></Drawer.Footer>
    </form></Form>
  </Drawer.Content></Drawer>;
}
