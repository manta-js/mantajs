import { coreLabel, useCoreLocale } from "../../../i18n/core-labels";
import { createDataTableColumnHelper } from "@medusajs/ui";
import { Link, useNavigate } from "react-router-dom";
import { RemoteTable } from "../../../components/table";
import { date, type Row } from "../../../lib/api";

const helper = createDataTableColumnHelper<Row>();
const createColumns = () => [
  helper.accessor("inventory_item", {
    header: coreLabel("Inventory item"),
    cell: ({ row }) => (
      <Link
        className="hover:underline"
        to={`/b2b/reservations/${row.original.id}`}
      >
        {row.original.inventory_item?.title ||
          row.original.inventory_item?.sku ||
          row.original.inventory_item_id}
      </Link>
    ),
  }),
  helper.accessor("quantity", { header: coreLabel("Quantity"), enableSorting: true }),
  helper.accessor("description", { header: coreLabel("Description") }),
  helper.accessor("created_at", {
    header: coreLabel("Created"),
    enableSorting: true,
    cell: ({ getValue }) => date(getValue()),
  }),
];

const Reservations = () => {
  useCoreLocale();
  const navigate = useNavigate();
  return (
    <RemoteTable
      path="/admin/b2b/reservations"
      collection="reservations"
      title={coreLabel("Reservations")}
      description={coreLabel("Stock reserved for company orders.")}
      columns={createColumns()}
      enableSorting
      pageSize={20}
      onRowClick={(row) => navigate(`/b2b/reservations/${row.id}`)}
    />
  );
};

export default Reservations;

export const handle = { breadcrumb: () => coreLabel("Reservations") };
