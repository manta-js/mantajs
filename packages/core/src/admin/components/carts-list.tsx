import { usePermissions } from "@medusajs/dashboard/hooks";
import { useTranslation } from "react-i18next";
import { createDataTableColumnHelper } from "@medusajs/ui";
import { Link, Outlet, useNavigate } from "react-router-dom";
import { RemoteTable } from "./table";
import { cartBuyerName } from "../lib/cart-contact";
import { useOrderCompanyFilter } from "../commerce/use-order-company-filter";
import { api, date, money, type Row } from "../lib/api";
const companyDirectory = { fetch: api };

export function CartsList() {
  const navigate = useNavigate();
  const companyFilter = useOrderCompanyFilter(companyDirectory);
  const canReadBuyer = usePermissions().hasPermission("customer:read");
  const { t } = useTranslation();
  const helper = createDataTableColumnHelper<Row>();
  return (
    <>
      <RemoteTable
        title={t("b2b.orders.carts")}
        path="/admin/b2b/carts"
        collection="carts"
        pageSize={20}
        enableSorting
        orderBy={[{ key: "created_at", label: t("fields.createdAt") }, { key: "updated_at", label: t("b2b.orders.updated") }]}
        filters={companyFilter ? [companyFilter] : []}
        columns={[
          helper.accessor("company_id", {
            header: t("fields.company"),
            cell: ({ row }) => (
              <Link className="font-medium hover:underline" to={`/b2b/companies/${encodeURIComponent(row.original.company_id)}`}>
                {row.original.company?.name || t("b2b.orders.companyUnavailable")}
              </Link>
            ),
          }),
          ...(canReadBuyer ? [
          helper.accessor("customer", {
            header: t("b2b.orders.buyer"),
            cell: ({ row }) => {
              return <Link className="font-medium hover:underline" to={`/b2b/carts/${row.original.id}`}>{cartBuyerName(row.original)}</Link>;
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
