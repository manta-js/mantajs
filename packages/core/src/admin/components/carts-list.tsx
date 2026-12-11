import { usePermissions } from "@medusajs/dashboard/hooks";
import { useTranslation } from "react-i18next";
import { Text, createDataTableColumnHelper } from "@medusajs/ui";
import { Link, Outlet, useNavigate } from "react-router-dom";
import { RemoteTable } from "./table";
import { cartContact } from "../lib/cart-contact";
import { date, money, type Row } from "../lib/api";
export function CartsList() {
  const navigate = useNavigate();
  const canReadContact = usePermissions().hasPermission("customer:read");
  const { t } = useTranslation();
  const helper = createDataTableColumnHelper<Row>();
  return (
    <>
      <RemoteTable
        title={t("b2b.orders.carts")}
        path="/admin/b2b/carts"
        collection="carts"
        pageSize={20}
        enableColumnVisibility
        columns={[
          helper.accessor("company_id", {
            header: t("fields.company"),
            cell: ({ row }) => (
              <Link className="font-medium hover:underline" to={`/b2b/companies/${encodeURIComponent(row.original.company_id)}`}>
                {row.original.company?.name || t("b2b.orders.companyUnavailable")}
              </Link>
            ),
          }),
          ...(canReadContact ? [
          helper.accessor("customer", {
            header: t("b2b.orders.contact"),
            cell: ({ row }) => {
              const contact = cartContact(row.original);
              return <div className="flex flex-col">
                <Link className="font-medium hover:underline" to={`/b2b/carts/${row.original.id}`}>{contact.name}</Link>
                {contact.email && contact.email !== contact.name && <Text size="small" className="text-ui-fg-subtle">{contact.email}</Text>}
              </div>;
            },
          })
          ] : []),
          helper.accessor("total", {
            header: t("b2b.orders.total"),
            cell: ({ row }) =>
              money(row.original.total, row.original.currency_code),
          }),
          helper.accessor("updated_at", {
            header: t("b2b.orders.updated"),
            cell: ({ getValue }) => date(getValue()),
          }),
        ]}
        onRowClick={(row) => navigate(`/b2b/carts/${row.id}`)}
      />
      <Outlet />
    </>
  );
}
