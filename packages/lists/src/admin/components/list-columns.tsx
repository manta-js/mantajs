import { listDetailPath } from "../lib/routes";
import { createDataTableColumnHelper, StatusBadge } from "@medusajs/ui";
import { PencilSquare, Trash } from "@medusajs/icons";
import { Link } from "react-router-dom";
import type { SavedList } from "../lib/client";
import { label } from "../i18n";

const helper = createDataTableColumnHelper<SavedList>();
type ColumnOptions = { fixedScope?: SavedList["scope"]; formatDate?: (date: string) => string; onEdit?: (list: SavedList) => void; onDelete?: (list: SavedList) => void };
export const createListColumns = ({ fixedScope, formatDate = date => date, onEdit, onDelete }: ColumnOptions = {}) => [
  helper.accessor("title", { header: label("Title"), enableSorting: true, cell: ({ row }) => <Link className="font-medium hover:underline" to={listDetailPath(row.original)}>{row.original.title}</Link> }),
  ...(!fixedScope ? [helper.accessor("scope", { header: label("Type"), enableSorting: true, cell: ({ getValue }) => ({ personal: label("Personal"), company: label("Company wishlist"), template: label("Merchant template") })[getValue()] })] : []),
  ...(fixedScope !== "template" ? [helper.accessor("owner_label", { header: label("Owner"), cell: ({ row }) => row.original.owner_label || (row.original.scope === "template" ? label("Merchant") : row.original.scope === "company" ? label("Unnamed company") : label("Unnamed customer")) })] : []),
  ...(fixedScope !== "company" ? [helper.accessor("published", { header: label("Publication"), enableSorting: true, cell: ({ row }) => row.original.scope === "template" ? <StatusBadge color={row.original.published ? "green" : "grey"}>{row.original.published ? label("Published") : label("Draft")}</StatusBadge> : "—" })] : []),
  helper.display({ id: "products", header: label("Products"), cell: ({ row }) => row.original.product_count ?? "—" }),
  helper.display({ id: "references", header: label("References"), cell: ({ row }) => row.original.reference_count ?? row.original.items?.length ?? "—" }),
  helper.display({ id: "units", header: label("Total quantity"), cell: ({ row }) => row.original.quantity_total ?? row.original.items?.reduce((sum, item) => sum + item.quantity, 0) ?? "—" }),
  helper.accessor("created_at", { header: label("Created"), enableSorting: true, cell: ({ getValue }) => formatDate(getValue()) }),
  ...(onEdit && onDelete ? [helper.action({ actions: [
    { label: label("Edit"), icon: <PencilSquare />, onClick: ({row}) => { if(row.original.scope === "template") onEdit(row.original); } },
    { label: label("Delete"), icon: <Trash />, onClick: ({row}) => { if(row.original.scope === "template") onDelete(row.original); } },
  ] })] : []),
];
