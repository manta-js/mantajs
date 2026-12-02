import { createDataTableColumnHelper } from "@medusajs/ui";
import { Link, useNavigate } from "react-router-dom";
import { RemoteTable } from "../../../components/table";
import { date, type Row } from "../../../lib/api";

const helper = createDataTableColumnHelper<Row>();
const columns = [
  helper.accessor("inventory_item", {
    header: "Inventory item",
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
  helper.accessor("quantity", { header: "Quantity", enableSorting: true }),
  helper.accessor("description", { header: "Description" }),
  helper.accessor("created_at", {
    header: "Created",
    enableSorting: true,
    cell: ({ getValue }) => date(getValue()),
  }),
];

const Reservations = () => {
  const navigate = useNavigate();
  return (
    <RemoteTable
      path="/admin/b2b/reservations"
      collection="reservations"
      title="B2B reservations"
      description="Stock reserved for company orders."
      columns={columns}
      enableSorting
      pageSize={20}
      onRowClick={(row) => navigate(`/b2b/reservations/${row.id}`)}
    />
  );
};

export default Reservations;

export const handle = { breadcrumb: () => "Reservations" };
