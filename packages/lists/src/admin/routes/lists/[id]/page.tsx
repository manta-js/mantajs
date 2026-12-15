import { listCollectionPath, listDetailPath } from "../../../lib/routes";
import { label, useListsLocale, paginationTranslations } from "../../../i18n";
import { PermissionGuard, useStorePermissions } from "@medusajs/dashboard/hooks";
import { Thumbnail } from "@medusajs/dashboard/components";
import { Button, Container, DataTable, Heading, StatusBadge, Text, createDataTableColumnHelper, useDataTable, usePrompt, toast } from "@medusajs/ui";
import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import { PencilSquare, Trash } from "@medusajs/icons";
import { api, ListItem, message, SavedList, useResource } from "../../../lib/client";
import { ListForm } from "../../../components/list-form";
import { ItemForm } from "../../../components/item-form";
import { ErrorState } from "../../../components/error-state";

const helper = createDataTableColumnHelper<ListItem>();
function ListDetail() {
  useListsLocale();
  const { id } = useParams();
  const location = useLocation();
  const resource = useResource<{ list: SavedList }>(`/admin/lists/${id}`);
  const list = resource.data?.list;
  const basePath = listCollectionPath(list?.scope);
  const collectionLabel = list?.scope === "template" ? "Product lists" : list?.scope === "company" ? "Company wishlists" : "Lists";
  const navigate = useNavigate();
  const prompt = usePrompt();
  const { canUpdate } = useStorePermissions();
  const [editing, setEditing] = useState(false);
  const [itemOpen, setItemOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<ListItem>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 20 });
  async function remove(item?: ListItem) {
    if (!await prompt({ title: item ? label("Remove product") : label("Delete list"), description: item ? label("Remove this product from the list?") : label("Delete this list and its items? Copies and existing carts remain available."), confirmText: label("Delete"), cancelText: label("Cancel") })) return;
    setBusy(true); setError("");
    try {
      await api(item ? `/admin/lists/${id}/items/${item.id}` : `/admin/lists/${id}`, "DELETE");
      if (item) { resource.refresh(); setPagination({ pageIndex: 0, pageSize: 20 }); toast.success(label("Product removed")); }
      else { toast.success(label("List deleted")); navigate(basePath); }
    } catch (error) { setError(message(error)); } finally { setBusy(false); }
  }
  const columns = [
    helper.accessor("variant_id", { header: label("Product"), cell: ({ row }) => <div className="flex items-center gap-x-3"><Thumbnail src={row.original.variant?.product?.thumbnail} alt={row.original.variant?.product?.title ?? ""} /><div>{row.original.variant?.product ? <Link className="font-medium hover:underline" to={`/products/${row.original.variant.product.id}`}>{row.original.variant.product.title}</Link> : <Text size="small">{label("Unavailable product")}</Text>}<Text size="small" className="text-ui-fg-subtle">{row.original.variant?.title ?? row.original.variant_id}</Text></div></div> }),
    helper.display({ id: "sku", header: "SKU", cell: ({ row }) => row.original.variant?.sku || "—" }),
    helper.accessor("quantity", { header: label("Quantity"), align: "right" }),
    ...(canUpdate ? [helper.action({ actions: [
      { label: label("Edit quantity"), icon: <PencilSquare />, onClick: ({ row }) => { setEditingItem(row.original); setItemOpen(true); } },
      { label: label("Remove"), icon: <Trash />, onClick: ({ row }) => { void remove(row.original); } },
    ] })] : []),
  ];
  const table = useDataTable({ columns, data: list?.items.slice(pagination.pageIndex * 20, (pagination.pageIndex + 1) * 20) ?? [], rowCount: list?.items.length ?? 0, getRowId: item => item.id, isLoading: resource.loading, pagination: { state: pagination, onPaginationChange: setPagination }, autoResetPageIndex: false });
  if (list && list.scope !== "personal" && location.pathname.startsWith("/lists/")) return <Navigate replace to={`${listDetailPath(list)}${location.search}${location.hash}`} />;
  if (!list) return <Container><Link to={basePath} className="text-ui-fg-subtle">{label(collectionLabel)}</Link><ErrorState error={resource.error} retry={resource.refresh} />{resource.loading && <Text aria-live="polite">{label("Loading list…")}</Text>}</Container>;
  return <div className="flex flex-col gap-y-4"><div><Link to={basePath} className="text-ui-fg-subtle hover:underline">{label(collectionLabel)}</Link><Text size="small" className="text-ui-fg-muted">{list.id}</Text></div>
    <Container className="p-0"><div className="flex items-center justify-between px-6 py-4"><Heading>{list.title}</Heading><PermissionGuard permission="store:update"><div className="flex gap-x-2"><Button size="small" variant="secondary" disabled={busy} onClick={() => setEditing(true)}>{label("Edit")}</Button><Button size="small" variant="danger" isLoading={busy} onClick={() => void remove()}>{label("Delete")}</Button></div></PermissionGuard></div><div className="flex flex-wrap gap-6 border-t px-6 py-4"><div><Text size="small" className="text-ui-fg-subtle">{label("Type")}</Text><Text>{list.scope === "template" ? label("Merchant template") : list.scope === "company" ? label("Company wishlist") : label("Personal list")}</Text></div><div><Text size="small" className="text-ui-fg-subtle">{label("Owner")}</Text>{<Text>{list.owner_label || (list.scope === "template" ? label("Merchant") : list.scope === "company" ? label("Unnamed company") : label("Unnamed customer"))}</Text>}</div>{list.scope === "template" && <div><Text size="small" className="text-ui-fg-subtle">{label("Publication")}</Text><StatusBadge color={list.published ? "green" : "grey"}>{list.published ? label("Published") : label("Draft")}</StatusBadge></div>}</div><ErrorState error={error || resource.error} retry={resource.refresh} /></Container>
    <Container className="p-0"><div className="flex items-center justify-between px-6 py-4"><div><Heading level="h2">{label("Products")}</Heading><Text size="small" className="text-ui-fg-subtle">{label("Current product references and quantities. Prices and stock are checked in the destination cart.")}</Text></div><PermissionGuard permission="store:update"><Button size="small" variant="secondary" disabled={busy} onClick={() => { setEditingItem(undefined); setItemOpen(true); }}>{label("Add product")}</Button></PermissionGuard></div><DataTable instance={table}><DataTable.Table emptyState={{ empty: { heading: label("No products yet"), description: label("Add a product variant to this list.") } }} /><DataTable.Pagination translations={paginationTranslations()} /></DataTable></Container>
    <ListForm list={list} open={editing} onOpenChange={setEditing} onSaved={() => { resource.refresh(); toast.success(label("List saved")); }} />
    <ItemForm listId={list.id} item={editingItem} open={itemOpen} onOpenChange={setItemOpen} onSaved={() => { resource.refresh(); toast.success(label("Product saved")); }} />
  </div>;
}
export default function Detail() { const { id } = useParams(); return <PermissionGuard permission="store:read"><ListDetail key={id} /></PermissionGuard>; }
