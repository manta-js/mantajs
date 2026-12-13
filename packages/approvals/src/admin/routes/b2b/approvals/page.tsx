import { NativeTableFilterMenu } from "@mantajs/core/admin-filter-menu";
import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { defineRouteConfig } from "@medusajs/admin-sdk";
import { CheckCircleSolid } from "@medusajs/icons";
import { PermissionGuard } from "@medusajs/dashboard/hooks";
import { Container, DataTable, Heading, StatusBadge, Text, createDataTableColumnHelper, useDataTable, type DataTableFilter, type DataTableFilteringState } from "@medusajs/ui";
import { label, useApprovalsLocale, paginationTranslations } from "../../../i18n";
import { useResource } from "../../../lib/client";
import type { Approval } from "../../../lib/types";
import { buyerName, date, exactMoney, statusColor, statusLabel } from "../../../lib/display";
import { DirectoryPicker, type Option } from "../../../components/directory-picker";
import { ErrorState } from "../../../components/error-state";
const helper = createDataTableColumnHelper<Approval>();
export function ApprovalsPage() {
 useApprovalsLocale(); const navigate = useNavigate(); const [params, setParams] = useSearchParams(); const [options, setOptions] = useState<Option[]>([]);
 const rawOffset = Number(params.get("offset") || 0); const offset = Number.isSafeInteger(rawOffset) && rawOffset >= 0 && rawOffset <= 100000 ? rawOffset : 0;
 const query = new URLSearchParams({ limit: "20", offset: String(offset) });
 for (const key of ["q", "status", "company_id", "buyer_id", "order"]) if (params.get(key)) query.set(key, params.get(key)!);
 const resource = useResource<{ approvals: Approval[]; count: number }>(`/admin/approvals?${query}`);
 const change = (values: Record<string, string | undefined>, reset = true) => setParams(previous => { const next = new URLSearchParams(previous); if (reset) next.delete("offset"); for (const [key, value] of Object.entries(values)) value !== undefined ? next.set(key, value) : next.delete(key); return next; });
 const companyId = params.get("company_id") || "";
 const remember = (option: Option) => setOptions(previous => [...previous.filter(row => row.value !== option.value), option]);
 const ownerFilter = (kind: "company" | "buyer") => {
  const key = kind === "company" ? "company_id" : "buyer_id"; const current = params.get(key) || "";
  const known = [...options]; for (const approval of resource.data?.approvals ?? []) { const value = kind === "company" ? approval.company_id : approval.buyer_id; if (!known.some(row => row.value === value)) known.push({ value, label: kind === "company" ? approval.company?.name || label("Unnamed company") : buyerName(approval.buyer) }); }
  if (current && !known.some(row => row.value === current)) known.push({ value: current, label: label(kind === "company" ? "Selected company" : "Selected Buyer") });
  return { id: key, type: "custom" as const, label: label(kind === "company" ? "Company" : "Buyer"), options: known, render: ({ value, onChange }: { value: unknown; onChange: (value: unknown) => void }) => <div className="w-80 p-3"><DirectoryPicker kind={kind} companyId={companyId} value={typeof value === "string" ? value : ""} selected={known.find(option => option.value === value)} onChange={next => onChange(next || null)} onSelected={remember} /></div> };
 };
 const filters: DataTableFilter[] = [{ id: "status", type: "radio", label: label("Status"), options: (["pending", "approved", "rejected", "invalidated"] as const).map(value => ({ value, label: statusLabel(value) })) }, ownerFilter("company"), ownerFilter("buyer")];
 const filtering: DataTableFilteringState = {}; for (const key of ["status", "company_id", "buyer_id"]) if (params.has(key)) filtering[key] = params.get(key);
 const columns = [helper.accessor("id", { header: label("Request"), cell: ({ getValue }) => <Link className="font-medium hover:underline" to={`/b2b/approvals/${encodeURIComponent(getValue())}`}>{getValue()}</Link> }), helper.accessor("company_id", { header: label("Company"), cell: ({ row }) => row.original.company?.name || label("Unnamed company") }), helper.accessor("buyer_id", { header: label("Buyer"), cell: ({ row }) => buyerName(row.original.buyer) }), helper.accessor("amount", { header: label("Amount"), enableSorting: true, cell: ({ row }) => exactMoney(row.original.amount, row.original.currency_code) }), helper.accessor("status", { header: label("Status"), enableSorting: true, cell: ({ getValue }) => <StatusBadge color={statusColor(getValue())}>{statusLabel(getValue())}</StatusBadge> }), helper.accessor("created_at", { header: label("Created"), enableSorting: true, cell: ({ getValue }) => date(getValue()) })];
 const order = params.get("order") || "-created_at";
 const table = useDataTable({ columns, data: resource.data?.approvals ?? [], rowCount: resource.data?.count ?? 0, getRowId: row => row.id, isLoading: resource.loading, autoResetPageIndex: false, filters,
  onRowClick: (event, row) => { if (!event.defaultPrevented && !(event.target as HTMLElement).closest("a,button,input,select,textarea,[role=menuitem]")) navigate(`/b2b/approvals/${encodeURIComponent(row.id)}`); },
  pagination: { state: { pageIndex: Math.floor(offset / 20), pageSize: 20 }, onPaginationChange: state => change({ offset: String(state.pageIndex * 20) }, false) },
  search: { state: params.get("q") || "", onSearchChange: value => change({ q: value }), debounce: 300 },
  sorting: { state: { id: order.replace(/^-/, ""), desc: order.startsWith("-") }, onSortingChange: state => change({ order: `${state.desc ? "-" : ""}${state.id}` }) },
  filtering: { state: filtering, onFilteringChange: values => { const updated = Object.fromEntries(["status", "company_id", "buyer_id"].map(key => [key, key in values ? typeof values[key] === "string" ? values[key] : "" : undefined])); if (updated.company_id !== companyId) updated.buyer_id = undefined; change(updated); } },
 });
 return <Container className="p-0"><div className="px-6 py-4"><Heading>{label("Approvals")}</Heading><Text size="small" className="text-ui-fg-subtle">{label("Review Company requests and their recorded purchase snapshots.")}</Text></div><ErrorState error={resource.error} retry={resource.refresh} /><DataTable instance={table}><DataTable.Toolbar translations={{ clearAll: label("Clear all") }} className="flex items-center justify-between px-6 py-3"><div role="group" aria-label={label("Add filter")}><NativeTableFilterMenu instance={table} label={label("Add filter")} disabledFilterIds={companyId ? [] : ["buyer_id"]} /></div><div className="flex items-center gap-x-2"><DataTable.Search placeholder={label("Search request or snapshot")} /><DataTable.SortingMenu /></div></DataTable.Toolbar><DataTable.Table emptyState={{ empty: { heading: label("No requests yet"), description: label("Company approval requests appear here.") }, filtered: { heading: label("No matching requests"), description: label("Change your search or filters.") } }} /><DataTable.Pagination translations={paginationTranslations()} /></DataTable><Text size="small" className="border-t px-6 py-4 text-ui-fg-subtle">{label("Company Buyers make decisions from their own account.")}</Text></Container>;
}
export const config = defineRouteConfig({ label: "Approvals", translationNs: "manta-approvals", icon: CheckCircleSolid, permissions: ["b2b_company:read"] });
export default function Approvals() { return <PermissionGuard permission="b2b_company:read"><ApprovalsPage /></PermissionGuard>; }
