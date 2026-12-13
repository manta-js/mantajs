import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import { defineRouteConfig } from "@medusajs/admin-sdk";
import { PermissionGuard } from "@medusajs/dashboard/hooks";
import { Button, Container, DataTable, Heading, Text, createDataTableColumnHelper, useDataTable } from "@medusajs/ui";
import { label, useApprovalsLocale, paginationTranslations } from "../../../i18n";
import { useResource } from "../../../lib/client";
import { buyerName, date } from "../../../lib/display";
import type { Buyer, Policy } from "../../../lib/types";
import { ErrorState } from "../../../components/error-state";
import { DirectoryPicker, type Option } from "../../../components/directory-picker";
import { PolicyForm } from "../../../components/policy-form";
type PolicyRow = Policy & { buyer?: Buyer | null };
const helper = createDataTableColumnHelper<PolicyRow>();
function SettingsPage() {
 useApprovalsLocale();
 const [params, setParams] = useSearchParams(); const companyId = params.get("company_id") || ""; const rawOffset = Number(params.get("offset") || 0); const offset = Number.isSafeInteger(rawOffset) && rawOffset >= 0 && rawOffset <= 100000 ? rawOffset : 0;
 const [selected, setSelected] = useState<Option>(); const [editing, setEditing] = useState<PolicyRow | "new" | null>(null);
 const company = useResource<{ company: { id: string; name: string } }>(companyId ? `/admin/b2b/companies/${encodeURIComponent(companyId)}` : null);
 const resource = useResource<{ policies: PolicyRow[]; count: number }>(companyId ? `/admin/b2b/companies/${encodeURIComponent(companyId)}/approval-policies?limit=20&offset=${offset}` : null);
 const columns = [helper.accessor("buyer_id", { header: label("Buyer"), cell: ({ row }) => buyerName(row.original.buyer) }), helper.display({ id: "eligibility", header: label("Status"), cell: ({ row }) => label(row.original.buyer?.active !== true ? "Inactive Buyer" : row.original.buyer?.role === "admin" ? "Admin — unlimited" : "Employee") }), helper.accessor("currency_code", { header: label("Currency"), cell: ({ getValue }) => getValue().toUpperCase() }), helper.accessor("limit", { header: label("Monthly limit"), cell: ({ getValue }) => getValue() }), helper.accessor("version", { header: label("Version") }), helper.accessor("updated_at", { header: label("Updated"), cell: ({ getValue }) => date(getValue()) }), helper.display({ id: "actions", cell: ({ row }) => row.original.buyer?.role === "employee" && row.original.buyer.active === true ? <PermissionGuard permission="b2b_company:update"><Button size="small" variant="transparent" onClick={() => setEditing(row.original)}>{label("Edit autonomy")}</Button></PermissionGuard> : null })];
 const table = useDataTable({ columns, data: resource.data?.policies ?? [], rowCount: resource.data?.count ?? 0, getRowId: row => row.id, isLoading: resource.loading && Boolean(companyId), autoResetPageIndex: false, pagination: { state: { pageIndex: Math.floor(offset / 20), pageSize: 20 }, onPaginationChange: state => setParams(previous => { const next = new URLSearchParams(previous); next.set("offset", String(state.pageIndex * 20)); return next; }) } });
 return <Container className="p-0"><div className="flex items-center justify-between gap-6 px-6 py-4"><div><Heading>{label("Approvals")}</Heading><Text size="small" className="text-ui-fg-subtle">{label("Monthly autonomy")}</Text></div><PermissionGuard permission="b2b_company:update"><Button size="small" variant="secondary" disabled={!companyId} onClick={() => setEditing("new")}>{label("Configure autonomy")}</Button></PermissionGuard></div>
 <div className="flex flex-col gap-y-3 border-t px-6 py-5"><Text size="small">{label("Configure exact monthly limits for active Employees, separately for each currency.")}</Text><label className="txt-compact-small-plus" htmlFor="approvals-company">{label("Company")}</label><div className="max-w-sm"><DirectoryPicker kind="company" value={companyId} selected={company.data ? { value: company.data.company.id, label: company.data.company.name } : selected} onSelected={setSelected} onChange={value => { setEditing(null); setParams(previous => { const next = new URLSearchParams(previous); next.delete("offset"); value ? next.set("company_id", value) : next.delete("company_id"); return next; }); }} /></div><Text size="small">{label("Zero means no autonomous order placement.")}</Text><Text size="small" className="text-ui-fg-subtle">{label("Company Admins have unlimited autonomy.")}</Text></div>
 <ErrorState error={resource.error || company.error} retry={() => { resource.refresh(); company.refresh(); }} />
 {companyId ? <DataTable instance={table}><DataTable.Table emptyState={{ empty: { heading: label("No policies yet"), description: label("Employees without a policy have no autonomous order placement.") } }} /><DataTable.Pagination translations={paginationTranslations()} /></DataTable> : <Text size="small" className="border-t px-6 py-5 text-ui-fg-subtle">{label("Select a company to review its monthly policies.")}</Text>}
 {editing && <PolicyForm key={`${companyId}:${editing === "new" ? "new" : editing.id}`} companyId={companyId} policy={editing === "new" ? undefined : editing} onClose={() => setEditing(null)} onSaved={resource.refresh} />}
 </Container>;
}
export const config = defineRouteConfig({ label: "Approvals", translationNs: "manta-approvals", permissions: ["b2b_company:read"] });
export default function ApprovalSettings() { return <PermissionGuard permission="b2b_company:read"><SettingsPage /></PermissionGuard>; }
