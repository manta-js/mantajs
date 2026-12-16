import { listCollectionPath, listDetailPath } from "../../../lib/routes";
import { label, useListsLocale, paginationTranslations } from "../../../i18n";
import { PermissionGuard, useStorePermissions } from "@medusajs/dashboard/hooks";
import { ActionMenu, LayoutComposer, Thumbnail, SectionRow } from "@medusajs/dashboard/components";
import { Button, Container, DataTable, Heading, StatusBadge, Text, createDataTableColumnHelper, useDataTable, usePrompt, toast } from "@medusajs/ui";
import { useState } from "react";
import { Link, Navigate, useLocation, useNavigate, useParams, useRevalidator, type LoaderFunctionArgs, type UIMatch } from "react-router-dom";
import { PencilSquare, Trash } from "@medusajs/icons";
import { api, ListItem, message, SavedList, useResource } from "../../../lib/client";
import { ListForm } from "../../../components/list-form";
import { ItemForm } from "../../../components/item-form";
import { ErrorState } from "../../../components/error-state";

export const loader = ({ params }: LoaderFunctionArgs) => api<{ list: SavedList }>(`/admin/lists/${encodeURIComponent(params.id!)}`);
export const handle = {
  breadcrumb: (match: UIMatch<{ list: SavedList }>) => match.loaderData?.list?.title ?? label("Lists"),
  seo: (match?: UIMatch<{ list: SavedList }>) => ({ title: match?.loaderData?.list?.title ?? label("Lists") }),
};
const helper = createDataTableColumnHelper<ListItem>();
function ListDetail() {
  useListsLocale();
  const { id } = useParams();
  const location = useLocation();
  const resource = useResource<{ list: SavedList }>(`/admin/lists/${id}`);
  const list = resource.data?.list;
  const basePath = listCollectionPath(list?.scope);
  const navigate = useNavigate();
  const revalidator = useRevalidator();
  const prompt = usePrompt();
  const { canUpdate } = useStorePermissions();
  const canManage = canUpdate && list?.scope === "template";
  const [editing, setEditing] = useState(false);
  const [itemOpen, setItemOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<ListItem>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [pagination, setPagination] = useState({ pageIndex: 0, pageSize: 20 });
  async function remove(item?: ListItem) {
    if (!canManage) return;
    if (!await prompt({ title: item ? label("Remove product") : label("Delete list"), description: item ? label("Remove this product from the list?") : label("Delete this list and its items? Copies and existing carts remain available."), confirmText: label("Delete"), cancelText: label("Cancel") })) return;
    setBusy(true); setError("");
    try {
      await api(item ? `/admin/lists/${id}/items/${item.id}` : `/admin/lists/${id}`, "DELETE");
      if (item) { resource.refresh(); setPagination({ pageIndex: 0, pageSize: 20 }); toast.success(label("Product removed")); }
      else { toast.success(label("List deleted")); navigate(basePath); }
    } catch (error) { setError(message(error)); } finally { setBusy(false); }
  }
  const columns = [
    helper.accessor("variant_id", { header: label("Product"), cell: ({ row }) => <div className="flex items-center gap-x-3"><Thumbnail src={row.original.variant?.product?.thumbnail} alt={row.original.variant?.product?.title ?? ""} /><div>{row.original.variant?.product ? <Link className="font-medium hover:underline" to={`/products/${row.original.variant.product.id}`}>{row.original.variant.product.title}</Link> : <Text size="small">{label("Unavailable product")}</Text>}<Text size="small" className="text-ui-fg-subtle">{row.original.variant?.title ?? "—"}</Text></div></div> }),
    helper.display({ id: "sku", header: "SKU", cell: ({ row }) => row.original.variant?.sku || "—" }),
    helper.accessor("quantity", { header: label("Quantity"), align: "right" }),
    ...(canManage ? [helper.action({ actions: [
      { label: label("Edit quantity"), icon: <PencilSquare />, onClick: ({ row }) => { setEditingItem(row.original); setItemOpen(true); } },
      { label: label("Remove"), icon: <Trash />, onClick: ({ row }) => { void remove(row.original); } },
    ] })] : []),
  ];
  const table = useDataTable({ columns, data: list?.items.slice(pagination.pageIndex * 20, (pagination.pageIndex + 1) * 20) ?? [], rowCount: list?.items.length ?? 0, getRowId: item => item.id, isLoading: resource.loading, pagination: { state: pagination, onPaginationChange: setPagination }, autoResetPageIndex: false });
  if (list && list.scope !== "personal" && location.pathname.startsWith("/lists/")) return <Navigate replace to={`${listDetailPath(list)}${location.search}${location.hash}`} />;
  if (!list) return <Container><ErrorState error={resource.error} retry={resource.refresh} />{resource.loading && <Text aria-live="polite">{label("Loading list…")}</Text>}</Container>;
  return <>
    <LayoutComposer
      widgetsZonePrefix="lists.details"
      preferredLayoutId="core:two-column"
      data={list}
      sections={{
        main: <>
          <LayoutComposer.Entry id="ListGeneralSection">
            <Container className="divide-y p-0">
              <div className="flex items-center justify-between px-6 py-4">
                <Heading>{list.title}</Heading>
                {canManage && <ActionMenu groups={[{ actions: [
                  { label: label("Edit"), icon: <PencilSquare />, disabled: busy, onClick: () => setEditing(true) },
                  { label: label("Delete"), icon: <Trash />, disabled: busy, onClick: () => { void remove(); } },
                ] }]} />}
              </div>
              {list.scope === "template" && <SectionRow title={label("Publication")} value={<StatusBadge color={list.published ? "green" : "grey"}>{list.published ? label("Published") : label("Draft")}</StatusBadge>} />}
              <ErrorState error={error || resource.error} retry={resource.refresh} />
            </Container>
          </LayoutComposer.Entry>
          <LayoutComposer.Entry id="ListProductsSection">
            <Container className="p-0">
              <div className="flex items-center justify-between px-6 py-4">
                <div className="min-w-0 flex-1"><Heading level="h2">{label("Products")}</Heading><Text size="small" className="text-ui-fg-subtle">{label("Current product references and quantities. Prices and stock are checked in the destination cart.")}</Text></div>
                {canManage && <PermissionGuard permission="product_variant:read"><Button size="small" variant="secondary" className="shrink-0 whitespace-nowrap" disabled={busy} onClick={() => { setEditingItem(undefined); setItemOpen(true); }}>{label("Add product")}</Button></PermissionGuard>}
              </div>
              <DataTable instance={table}><DataTable.Table emptyState={{ empty: { heading: label("No products yet"), description: canManage ? label("Add a product variant to this list.") : undefined } }} /><DataTable.Pagination translations={paginationTranslations()} /></DataTable>
            </Container>
          </LayoutComposer.Entry>
        </>,
        side: <LayoutComposer.Entry id="ListOwnerSection">
          <Container className="divide-y p-0">
            <div className="px-6 py-4"><Heading level="h2">{label(list.scope === "company" ? "Company" : list.scope === "personal" ? "Customer" : "Owner")}</Heading></div>
            <SectionRow title={label("Name")} value={list.owner_label || label(list.scope === "template" ? "Merchant" : list.scope === "company" ? "Unnamed company" : "Unnamed customer")} />
          </Container>
        </LayoutComposer.Entry>,
      }}
    />
    {canManage && <>
      <ListForm list={list} open={editing} onOpenChange={setEditing} onSaved={() => { resource.refresh(); void revalidator.revalidate(); toast.success(label("List saved")); }} />
      <ItemForm listId={list.id} existingVariantIds={list.items.map(item => item.variant_id)} item={editingItem} open={itemOpen} onOpenChange={setItemOpen} onSaved={() => { resource.refresh(); toast.success(label("Product saved")); }} />
    </>}
  </>;
}
export default function Detail() { const { id } = useParams(); return <PermissionGuard permission="store:read"><ListDetail key={id} /></PermissionGuard>; }
