import { NativeTableFilterMenu } from "@mantajs/core/admin-filter-menu";
import { label, useListsLocale, paginationTranslations } from "../../i18n";
import { defineRouteConfig } from "@medusajs/admin-sdk";
import { ListBullet } from "@medusajs/icons";
import { PermissionGuard } from "@medusajs/dashboard/hooks";
import { Button, Container, DataTable, Heading, StatusBadge, Text, useDataTable, type DataTableFilter, type DataTableFilteringState } from "@medusajs/ui";
import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { SavedList, useResource } from "../../lib/client";
import { ListForm } from "../../components/list-form";
import { ErrorState } from "../../components/error-state";
import { listQuery } from "../../lib/query";
import { createListColumns } from "../../components/list-columns";
import { OwnerFilter, type OwnerOption } from "../../components/owner-filter";

const createFilters = () => [
  { id: "scope", type: "radio" as const, label: label("Type"), options: [{ value: "personal", label: label("Personal") }, { value: "company", label: label("Company") }, { value: "template", label: label("Merchant template") }] },
  { id: "published", type: "radio" as const, label: label("Publication"), options: [{ value: "true", label: label("Published templates") }, { value: "false", label: label("Unpublished lists") }] },
];
function ListsPage() {
  useListsLocale();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const [ownerOptions, setOwnerOptions] = useState<OwnerOption[]>([]);
  const query = listQuery(params);
  const offset = Number(query.get("offset"));
  const q = params.get("q") ?? "";
  const order = params.get("order") || "-created_at";
  const resource = useResource<{ lists: SavedList[]; count: number }>(`/admin/lists?${query}`);
  const change = (values: Record<string, string | undefined>, reset = true) => setParams(previous => {
    const next = new URLSearchParams(previous);
    if (reset) next.delete("offset");
    for (const [key, value] of Object.entries(values)) { if (value !== undefined) next.set(key, value); else next.delete(key); }
    return next;
  });
  const filterKeys = ["scope", "published", "company_id", "customer_id"];
  const filtering: DataTableFilteringState = {};
  for (const key of filterKeys) if (params.has(key)) filtering[key] = params.get(key) || null;
  const ownerFilter = (id: "company_id" | "customer_id", scope: "company" | "personal") => {
    const options = [...ownerOptions];
    for (const list of resource.data?.lists ?? []) {
      const value = list[id];
      if (value && list.owner_label && !options.some(option => option.value === value)) options.push({ value, label: list.owner_label });
    }
    const current = params.get(id);
    if (current && !options.some(option => option.value === current)) options.push({ value: current, label: label(scope === "company" ? "Selected company" : "Selected customer") });
    return { id, type: "custom" as const, label: label(scope === "company" ? "Company" : "Customer"), options,
      render: ({ value, onChange }: { value: unknown; onChange: (value: unknown) => void }) => <OwnerFilter scope={scope} value={value} onChange={onChange} onSelected={option => setOwnerOptions(previous => previous.some(row => row.value === option.value && row.label === option.label) ? previous : [...previous.filter(row => row.value !== option.value), option])} />,
    };
  };
  const filters: DataTableFilter[] = [...createFilters(), ownerFilter("company_id", "company"), ownerFilter("customer_id", "personal")];
  const customerFilterAvailable = params.get("scope") === "personal" || params.has("customer_id");
  const table = useDataTable({
    columns: createListColumns(), data: resource.data?.lists ?? [], rowCount: resource.data?.count ?? 0, getRowId: row => row.id,
    filters, isLoading: resource.loading, autoResetPageIndex: false,
    onRowClick: (event, row) => { if (!event.defaultPrevented && !(event.target as HTMLElement).closest("a,button,input,select,textarea,[role=menuitem]")) navigate(`/lists/${row.id}`); },
    pagination: { state: { pageIndex: Math.floor(offset / 20), pageSize: 20 }, onPaginationChange: state => change({ offset: String(state.pageIndex * 20) }, false) },
    search: { state: q, onSearchChange: value => change({ q: value || undefined }), debounce: 300 },
    filtering: { state: filtering, onFilteringChange: values => change(Object.fromEntries(filterKeys.map(key => [key, key in values ? typeof values[key] === "string" ? values[key] : "" : undefined]))) },
    sorting: { state: { id: order.replace(/^-/, ""), desc: order.startsWith("-") }, onSortingChange: state => change({ order: `${state.desc ? "-" : ""}${state.id}` }) },
  });
  return <Container className="p-0"><div className="flex items-center justify-between px-6 py-4"><div><Heading>{label("Lists")}</Heading><Text size="small" className="text-ui-fg-subtle">{label("Personal lists, shared Company lists and merchant templates.")}</Text></div><PermissionGuard permission="store:update"><Button size="small" variant="secondary" onClick={() => setCreating(true)}>{label("Create list")}</Button></PermissionGuard></div>
    <ErrorState error={resource.error} retry={resource.refresh} />
    <DataTable instance={table}><DataTable.Toolbar translations={{ clearAll: label("Clear all") }} className="flex items-center justify-between px-6 py-3"><div role="group" aria-label={label("Add filter")}><NativeTableFilterMenu instance={table} label={label("Add filter")} disabledFilterIds={customerFilterAvailable ? [] : ["customer_id"]} /></div><div className="flex items-center gap-x-2"><DataTable.Search placeholder={label("Search title or list ID")} /><DataTable.SortingMenu /></div></DataTable.Toolbar><DataTable.Table emptyState={{ empty: { heading: label("No lists yet"), description: label("Create a list or merchant template to get started.") }, filtered: { heading: label("No matching lists"), description: label("Change your search or filters.") } }} /><DataTable.Pagination translations={paginationTranslations()} /></DataTable>
    <ListForm open={creating} onOpenChange={setCreating} onSaved={list => navigate(`/lists/${list.id}`)} />
  </Container>;
}
export const config = defineRouteConfig({ label: "Lists", translationNs: "manta-lists", icon: ListBullet });
export default function Lists() { return <PermissionGuard permission="store:read"><ListsPage /></PermissionGuard>; }
