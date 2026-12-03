import { createDataTableColumnHelper } from "@medusajs/ui";
import { Link, Outlet, useNavigate } from "react-router-dom";
import { RemoteTable } from "./table";
import { date, money, type Row } from "../lib/api";
export function CartsList() {
  const navigate = useNavigate();
  const helper = createDataTableColumnHelper<Row>();
  return (
    <>
      <RemoteTable
        title="Carts"
        description="Company customer carts. A cart remains separate from a commercial negotiation."
        path="/admin/b2b/carts"
        collection="carts"
        pageSize={20}
        enableColumnVisibility
        columns={[
          helper.accessor("id", {
            header: "Cart",
            cell: ({ getValue }) => (
              <Link to={`/b2b/carts/${getValue()}`}>{getValue()}</Link>
            ),
          }),
          helper.accessor("company_id", {
            header: "Company",
            cell: ({ row }) =>
              row.original.company?.name || row.original.company_id,
          }),
          helper.accessor("email", { header: "Contact" }),
          helper.accessor("total", {
            header: "Total",
            cell: ({ row }) =>
              money(row.original.total, row.original.currency_code),
          }),
          helper.accessor("updated_at", {
            header: "Updated",
            cell: ({ getValue }) => date(getValue()),
          }),
        ]}
        onRowClick={(row) => navigate(`/b2b/carts/${row.id}`)}
      />
      <Outlet />
    </>
  );
}
