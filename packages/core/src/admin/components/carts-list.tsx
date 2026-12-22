import { CartStatusBadge } from "./cart-status-badge";
import { usePermissions } from "@medusajs/dashboard/hooks";
import { useTranslation } from "react-i18next";
import { createDataTableColumnHelper } from "@medusajs/ui";
import { Outlet } from "react-router-dom";
import { RemoteTable } from "./table";
import { cartProductCounts } from "../lib/cart-product-counts";
import { cartBuyerName } from "../lib/cart-contact";
import { useOrderCompanyFilter } from "../commerce/use-order-company-filter";
import { api, date, money, type Row } from "../lib/api";
const companyDirectory = { fetch: api };

export function CartsList() {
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
              <span>{row.original.company?.name || t("b2b.orders.companyUnavailable")}</span>
            ),
          }),
          ...(canReadBuyer ? [
          helper.accessor("customer", {
            header: t("b2b.orders.buyer"),
            cell: ({ row }) => {
              return <span>{cartBuyerName(row.original)}</span>;
            },
          })
          ] : []),
          helper.display({
            id: "status",
            header: t("b2b.cartDetail.status"),
            cell: ({ row }) => <CartStatusBadge cart={row.original} />,
          }),
          helper.accessor("items", {
            header: t("b2b.orders.productReferences"),
            cell: ({ row }) => cartProductCounts(row.original.items).references,
          }),
          helper.display({
            id: "quantity",
            header: t("b2b.orders.totalQuantity"),
            cell: ({ row }) => cartProductCounts(row.original.items).quantity,
          }),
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
        navigateTo={(row) => `/b2b/carts/${row.id}`}
      />
      <Outlet />
    </>
  );
}
