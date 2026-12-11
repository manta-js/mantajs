import { Text, createDataTableColumnHelper } from "@medusajs/ui";
import { Link, Outlet, useNavigate } from "react-router-dom";
import { RemoteTable } from "./table";
import { cartContact } from "../lib/cart-contact";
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
          helper.accessor("company_id", {
            header: "Company",
            cell: ({ row }) => (
              <Link className="font-medium hover:underline" to={`/b2b/companies/${row.original.company_id}`}>
                {row.original.company?.name || "Unknown company"}
              </Link>
            ),
          }),
          helper.accessor("customer", {
            header: "Contact",
            cell: ({ row }) => {
              const contact = cartContact(row.original);
              return <div className="flex flex-col">
                <Link className="font-medium hover:underline" to={`/b2b/carts/${row.original.id}`}>{contact.name}</Link>
                {contact.email && contact.email !== contact.name && <Text size="small" className="text-ui-fg-subtle">{contact.email}</Text>}
              </div>;
            },
          }),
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
