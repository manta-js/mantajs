import { defineRouteConfig } from "@medusajs/admin-sdk";
import { ListBullet } from "@medusajs/icons";
import { PermissionGuard } from "@medusajs/dashboard/hooks";
import { Button, Container, DataTable, Heading, StatusBadge, Text, createDataTableColumnHelper, useDataTable, type DataTableFilteringState } from "@medusajs/ui";
import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { SavedList, useResource } from "../../lib/client";
import { ListForm } from "../../components/list-form";
import { ErrorState } from "../../components/error-state";
import { listQuery } from "../../lib/query";

const helper = createDataTableColumnHelper<SavedList>();
const columns = [
  helper.accessor("title", { header: "Title", enableSorting: true, cell: ({ row }) => <Link className="text-ui-fg-base font-medium hover:underline" to={`/lists/${row.original.id}`}>{row.original.title}</Link> }),
  helper.accessor("scope", { header: "Type", enableSorting: true, cell: ({ getValue }) => ({ personal: "Personal", company: "Company", template: "Merchant template" })[getValue()] }),
  helper.accessor("owner_label", { header: "Owner", cell: ({ row }) => row.original.company_id ? <Link to={`/b2b/companies/${row.original.company_id}`}>{row.original.owner_label}</Link> : row.original.customer_id ? <Link to={`/customers/${row.original.customer_id}`}>{row.original.owner_label}</Link> : "Merchant" }),
  helper.accessor("published", { header: "Publication", enableSorting: true, cell: ({ row }) => row.original.scope === "template" ? <StatusBadge color={row.original.published ? "green" : "grey"}>{row.original.published ? "Published" : "Draft"}</StatusBadge> : "—" }),
  helper.accessor("created_at", { header: "Created", enableSorting: true, cell: ({ getValue }) => new Date(getValue()).toLocaleDateString() }),
];
const filters = [
  { id: "scope", type: "radio" as const, label: "Type", options: [{ value: "personal", label: "Personal" }, { value: "company", label: "Company" }, { value: "template", label: "Merchant template" }] },
  { id: "published", type: "radio" as const, label: "Publication", options: [{ value: "true", label: "Published templates" }, { value: "false", label: "Unpublished lists" }] },
];
function ListsPage() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const query = listQuery(params);
  const offset = Number(query.get("offset"));
  const q = params.get("q") ?? "";
  const order = params.get("order") || "-created_at";
  const resource = useResource<{ lists: SavedList[]; count: number }>(`/admin/lists?${query}`);
  const change = (values: Record<string, string | undefined>, reset = true) => setParams(previous => {
    const next = new URLSearchParams(previous);
    if (reset) next.delete("offset");
    for (const [key, value] of Object.entries(values)) { if (value) next.set(key, value); else next.delete(key); }
    return next;
  });
  const filtering: DataTableFilteringState = {};
  for (const key of ["scope", "published"]) { const value = params.get(key); if (value) filtering[key] = value; }
  const table = useDataTable({
    columns, data: resource.data?.lists ?? [], rowCount: resource.data?.count ?? 0, getRowId: row => row.id,
    filters, isLoading: resource.loading, autoResetPageIndex: false,
    pagination: { state: { pageIndex: Math.floor(offset / 20), pageSize: 20 }, onPaginationChange: state => change({ offset: String(state.pageIndex * 20) }, false) },
    search: { state: q, onSearchChange: value => change({ q: value }), debounce: 300 },
    filtering: { state: filtering, onFilteringChange: values => change({ scope: typeof values.scope === "string" ? values.scope : undefined, published: typeof values.published === "string" ? values.published : undefined }) },
    sorting: { state: { id: order.replace(/^-/, ""), desc: order.startsWith("-") }, onSortingChange: state => change({ order: `${state.desc ? "-" : ""}${state.id}` }) },
  });
  return <Container className="p-0"><div className="flex items-center justify-between px-6 py-4"><div><Heading>Lists</Heading><Text size="small" className="text-ui-fg-subtle">Personal lists, shared Company lists and merchant templates.</Text></div><PermissionGuard permission="store:update"><Button size="small" variant="secondary" onClick={() => setCreating(true)}>Create list</Button></PermissionGuard></div>
    <ErrorState error={resource.error} retry={resource.refresh} />
    <DataTable instance={table}><DataTable.Toolbar className="flex items-center justify-between px-6 py-3"><DataTable.FilterMenu /><div className="flex items-center gap-x-2"><DataTable.Search placeholder="Search title or list ID" /><DataTable.SortingMenu /></div></DataTable.Toolbar><DataTable.FilterBar /><DataTable.Table emptyState={{ empty: { heading: "No lists yet", description: "Create a list or merchant template to get started." }, filtered: { heading: "No matching lists", description: "Change your search or filters." } }} /><DataTable.Pagination /></DataTable>
    <ListForm open={creating} onOpenChange={setCreating} onSaved={list => navigate(`/lists/${list.id}`)} />
  </Container>;
}
export const config = defineRouteConfig({ label: "Lists", icon: ListBullet });
export default function Lists() { return <PermissionGuard permission="store:read"><ListsPage /></PermissionGuard>; }
