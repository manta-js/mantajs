import { listCollectionPath, listDetailPath } from "../../lib/routes";
import { NativeTableFilterMenu } from "@mantajs/core/admin-filter-menu";
import { label, useListsLocale, paginationTranslations } from "../../i18n";
import { PermissionGuard, useStorePermissions, useDate } from "@medusajs/dashboard/hooks";
import { Button, Container, DataTable, Heading, StatusBadge, Text, useDataTable, type DataTableFilter, type DataTableFilteringState, usePrompt, toast } from "@medusajs/ui";
import { useState } from "react";
import { Navigate, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { SavedList, useResource, api, message } from "../../lib/client";
import { ListForm } from "../../components/list-form";
import { ErrorState } from "../../components/error-state";
import { listQuery } from "../../lib/query";
import { createListColumns } from "../../components/list-columns";
import { OwnerFilter, type OwnerOption } from "../../components/owner-filter";

const createFilters = () => [
  { id: "scope", type: "radio" as const, label: label("Type"), options: [{ value: "personal", label: label("Personal") }, { value: "company", label: label("Company") }, { value: "template", label: label("Merchant template") }] },
  { id: "published", type: "radio" as const, label: label("Publication"), options: [{ value: "true", label: label("Published") }, { value: "false", label: label("Draft") }] },
];
function ListsPage({ fixedScope }: { fixedScope?: SavedList["scope"] }) {
  useListsLocale();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<SavedList>();
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);
  const {canUpdate} = useStorePermissions();
  const {getFullDate} = useDate();
  const prompt = usePrompt();
  const [ownerOptions, setOwnerOptions] = useState<OwnerOption[]>([]);
  const query = listQuery(params);
  if (fixedScope) { query.set("scope", fixedScope); query.delete("customer_id"); if (fixedScope === "template") query.delete("company_id"); }
  const title = fixedScope === "template" ? "Product lists" : fixedScope === "company" ? "Company wishlists" : "Lists";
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
  const filterKeys = fixedScope === "company" ? ["company_id"] : fixedScope === "template" ? ["published"] : ["scope", "published", "company_id", "customer_id"];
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
  const filters: DataTableFilter[] = [...createFilters().filter(filter => !(fixedScope && filter.id === "scope") && !(fixedScope === "company" && filter.id === "published")), ...(fixedScope !== "template" ? [ownerFilter("company_id", "company")] : []), ...(!fixedScope ? [ownerFilter("customer_id", "personal")] : [])];
  const customerFilterAvailable = params.get("scope") === "personal" || params.has("customer_id");
  async function remove(list: SavedList) {
    if (!canUpdate || fixedScope !== "template" || list.scope !== "template" || busy) return;
    if (!await prompt({title:label("Delete list"),description:label("Delete this list and its items? Copies and existing carts remain available."),confirmText:label("Delete"),cancelText:label("Cancel")})) return;
    setBusy(true);setActionError("");
    try { await api(`/admin/lists/${encodeURIComponent(list.id)}`,"DELETE");resource.refresh();toast.success(label("List deleted")); }
    catch(error) {setActionError(message(error));} finally {setBusy(false);}
  }
  const table = useDataTable({
    columns: createListColumns({fixedScope,formatDate:date=>getFullDate({date}),...(canUpdate && fixedScope === "template" ? {onEdit:(list:SavedList)=>{if(!busy && list.scope === "template")setEditing(list);},onDelete:(list:SavedList)=>{void remove(list);}} : {})}), data: resource.data?.lists ?? [], rowCount: resource.data?.count ?? 0, getRowId: row => row.id,
    filters, isLoading: resource.loading, autoResetPageIndex: false,
    onRowClick: (event, row) => { if (!event.defaultPrevented && !(event.target as HTMLElement).closest("a,button,input,select,textarea,[role=menuitem]")) navigate(listDetailPath(row)); },
    pagination: { state: { pageIndex: Math.floor(offset / 20), pageSize: 20 }, onPaginationChange: state => change({ offset: String(state.pageIndex * 20) }, false) },
    search: { state: q, onSearchChange: value => change({ q: value || undefined }), debounce: 300 },
    filtering: { state: filtering, onFilteringChange: values => change(Object.fromEntries(filterKeys.map(key => [key, key in values ? typeof values[key] === "string" ? values[key] : "" : undefined]))) },
    sorting: { state: { id: order.replace(/^-/, ""), desc: order.startsWith("-") }, onSortingChange: state => change({ order: `${state.desc ? "-" : ""}${state.id}` }) },
  });
  if (!fixedScope && ["company", "template"].includes(params.get("scope") || "")) return <Navigate replace to={`${listCollectionPath(params.get("scope") as SavedList["scope"])}${location.search}${location.hash}`} />;
  return <Container className="divide-y p-0"><div className="flex items-center justify-between px-6 py-4"><div><Heading>{label(title)}</Heading><Text size="small" className="text-ui-fg-subtle">{label(fixedScope === "template" ? "Ready-to-use product selections published for business customers." : fixedScope === "company" ? "Shared purchase lists owned by each company." : "Personal lists, shared Company wishlists and merchant templates.")}</Text></div>{fixedScope === "template" && <PermissionGuard permission="store:update"><Button size="small" variant="secondary" onClick={() => setCreating(true)}>{label(fixedScope === "template" ? "Create product list" : "Create list")}</Button></PermissionGuard>}</div>
    <ErrorState error={actionError || resource.error} retry={resource.refresh} />
    <DataTable instance={table}><DataTable.Toolbar translations={{ clearAll: label("Clear all") }} className="flex items-center justify-between px-6 py-3"><div role="group" aria-label={label("Add filter")}><NativeTableFilterMenu instance={table} label={label("Add filter")} disabledFilterIds={customerFilterAvailable ? [] : ["customer_id"]} /></div><div className="flex items-center gap-x-2"><DataTable.Search placeholder={label("Search title or list ID")} /><DataTable.SortingMenu /></div></DataTable.Toolbar><DataTable.Table emptyState={{ empty: { heading: label("No lists yet"), description: label("Create a list or merchant template to get started.") }, filtered: { heading: label("No matching lists"), description: label("Change your search or filters.") } }} /><DataTable.Pagination translations={paginationTranslations()} /></DataTable>
    {canUpdate && fixedScope === "template" && editing && <ListForm list={editing} open={!!editing} onOpenChange={open=>{if(!open)setEditing(undefined);}} onSaved={()=>{setEditing(undefined);resource.refresh();toast.success(label("List saved"));}} />}
    {fixedScope === "template" && <ListForm fixedScope={fixedScope} open={creating} onOpenChange={setCreating} onSaved={list => navigate(listDetailPath(list))} />}
  </Container>;
}
export function ListCollection({ scope }: { scope?: SavedList["scope"] }) { return <PermissionGuard permission="store:read"><ListsPage fixedScope={scope} /></PermissionGuard>; }
export default function Lists() { return <ListCollection />; }

export const handle = { breadcrumb: () => label("Lists"), seo: () => ({ title: label("Lists") }) };
