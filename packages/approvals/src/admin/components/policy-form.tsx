import { useState } from "react";
import { useForm } from "react-hook-form";
import { Form } from "@medusajs/dashboard/components";
import { Button, CurrencyInput, Drawer, Text, toast } from "@medusajs/ui";
import { api, message } from "../lib/client";
import { label, useApprovalsLocale } from "../i18n";
import { buyerName } from "../lib/display";
import type { Buyer, Policy } from "../lib/types";
import { DirectoryPicker, type Option } from "./directory-picker";
import { ErrorState } from "./error-state";
type Values = { buyer_id: string; currency_code: string; limit: string };
export function PolicyForm({ companyId, policy, onClose, onSaved }: { companyId: string; policy?: Policy & { buyer?: Buyer | null }; onClose: () => void; onSaved: () => void }) {
 useApprovalsLocale();
 const form = useForm<Values>({ defaultValues: { buyer_id: policy?.buyer_id ?? "", currency_code: policy?.currency_code ?? "", limit: policy?.limit ?? "0" } });
 const [error, setError] = useState(""); const [currency, setCurrency] = useState<Option | undefined>(policy ? { value: policy.currency_code, label: policy.currency_code.toUpperCase() } : undefined);
 const code = form.watch("currency_code");
 async function save(values: Values) { setError(""); try { await api(`/admin/b2b/companies/${encodeURIComponent(companyId)}/approval-policies`, "POST", values); toast.success(label("Autonomy saved")); onSaved(); onClose(); } catch (error) { setError(message(error)); } }
 return <Drawer open onOpenChange={open => { if (!open && !form.formState.isSubmitting) onClose(); }}><Drawer.Content><Drawer.Header><Drawer.Title>{label(policy ? "Edit autonomy" : "Configure autonomy")}</Drawer.Title><Drawer.Description>{label("Configure exact monthly limits for active Employees, separately for each currency.")}</Drawer.Description></Drawer.Header><Form {...form}><form onSubmit={form.handleSubmit(save)} className="flex min-h-0 flex-1 flex-col"><Drawer.Body className="flex flex-col gap-y-6"><ErrorState error={error} />
 <Form.Field control={form.control} name="buyer_id" rules={{ required: label("Select an Employee") }} render={({ field }) => <Form.Item><Form.Label>{label("Employee")}</Form.Label><Form.Control><DirectoryPicker kind="buyer" employeesOnly companyId={companyId} value={field.value} onChange={field.onChange} disabled={Boolean(policy)} selected={policy ? { value: policy.buyer_id, label: buyerName(policy.buyer) } : undefined} /></Form.Control><Form.ErrorMessage /></Form.Item>} />
 <Form.Field control={form.control} name="currency_code" rules={{ required: label("Select a currency") }} render={({ field }) => <Form.Item><Form.Label>{label("Currency")}</Form.Label><Form.Control><DirectoryPicker kind="currency" value={field.value} onChange={field.onChange} disabled={Boolean(policy)} selected={currency} onSelected={setCurrency} /></Form.Control><Form.ErrorMessage /></Form.Item>} />
 <Form.Field control={form.control} name="limit" rules={{ required: label("Enter a monthly limit"), validate: value => /^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value) || label("Enter a non-negative exact decimal") }} render={({ field: { onChange, ...field } }) => <Form.Item><Form.Label>{label("Monthly limit")}</Form.Label><Form.Control><CurrencyInput {...field} code={code.toUpperCase()} symbol={currency?.symbol ?? ""} allowNegativeValue={false} disableAbbreviations disableGroupSeparators decimalSeparator="." decimalsLimit={20} formatValueOnBlur={false} onValueChange={value => onChange(value ?? "")} /></Form.Control><Form.ErrorMessage /></Form.Item>} />
 <Text size="small" className="text-ui-fg-subtle">{label("Use major currency units, for example 500.25. Changing a limit does not reset monthly spending.")}</Text><Text size="small">{label("Zero means no autonomous order placement.")}</Text><Text size="small" className="text-ui-fg-subtle">{label("Company Admins have unlimited autonomy.")}</Text>
 </Drawer.Body><Drawer.Footer><Button type="button" variant="secondary" disabled={form.formState.isSubmitting} onClick={onClose}>{label("Cancel")}</Button><Button type="submit" isLoading={form.formState.isSubmitting}>{label("Save")}</Button></Drawer.Footer></form></Form></Drawer.Content></Drawer>;
}
