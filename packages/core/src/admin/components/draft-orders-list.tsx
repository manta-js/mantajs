import { useMemo } from "react";
import { Button, Text, createDataTableColumnHelper } from "@medusajs/ui";
import { usePermissions } from "@medusajs/dashboard/hooks";
import { useTranslation } from "react-i18next";
import { Link, Outlet, useLocation, useNavigate } from "react-router-dom";
import { RemoteTable } from "./table";
import { api, date, type Row } from "../lib/api";
import { useOrderCompanyFilter } from "../commerce/use-order-company-filter";
import { companyOrderIdentity } from "../commerce/order-identity";

/** The list shares the Orders toolbar; native Draft creation and details stay intact. */
export function DraftOrdersList() {
  const { t } = useTranslation();
  const { hasPermission } = usePermissions();
  const navigate = useNavigate();
  const location = useLocation();
  const client = useMemo(() => ({ fetch: api }), []);
  const companyFilter = useOrderCompanyFilter(client);
  const canCreate = (["order:read", "order:create", "region:read", "sales_channel:read"] as const).every(permission => hasPermission(permission));
  const canReadBuyer = hasPermission("customer:read");
  const column = createDataTableColumnHelper<Row>();
  return <>
    <RemoteTable
      title={t("draftOrders.domain")} headingLevel="h1"
      path="/admin/b2b/draft-orders?fields=%2Bcustomer.*,%2Bsales_channel.*,%2Bregion.*,%2Bemail,%2Bdisplay_id,%2Btotal,%2Bcurrency_code"
      collection="draft_orders" pageSize={20} enableSorting queryPrefix=""
      actions={canCreate ? <Button size="small" variant="secondary" asChild><Link to={`create${location.search}`}>{t("actions.create")}</Link></Button> : undefined}
      orderBy={[
        { key: "display_id", label: t("orders.fields.displayId") },
        { key: "created_at", label: t("fields.createdAt") },
        { key: "updated_at", label: t("fields.updatedAt") },
      ]}
      filters={[
        ...(companyFilter ? [companyFilter] : []),
        { key: "created_at", label: t("fields.createdAt"), type: "date" as const },
        { key: "updated_at", label: t("fields.updatedAt"), type: "date" as const },
      ]}
      columns={[
        column.accessor("display_id", { header: t("orders.fields.displayId"), enableSorting: true, cell: ({ getValue }) => `#${getValue()}` }),
        column.accessor("created_at", { header: t("fields.date"), enableSorting: true, cell: ({ getValue }) => <Text size="small" className="whitespace-nowrap">{date(getValue())}</Text> }),
        column.display({ id: "company", header: t("b2b.orders.company"), cell: ({ row }) => <Text size="small" className="max-w-56 truncate">{companyOrderIdentity({ company: row.original.company, b2b_context: row.original.b2b_context }).company}</Text> }),
        ...(canReadBuyer ? [column.display({ id: "customer", header: t("fields.customer"), cell: ({ row }) => <Text size="small" className="max-w-56 truncate">{[row.original.customer?.first_name, row.original.customer?.last_name].filter(Boolean).join(" ") || row.original.customer?.email || row.original.email || "—"}</Text> })] : []),
        column.display({ id: "sales_channel", header: t("fields.salesChannel"), cell: ({ row }) => row.original.sales_channel?.name || "—" }),
        column.display({ id: "region", header: t("fields.region"), cell: ({ row }) => row.original.region?.name || "—" }),
      ]}
      onRowClick={row => navigate(`${row.id}${location.search}`)}
      emptyState={{ heading: t("draftOrders.list.noRecordsMessage"), description: t("draftOrders.list.description") }}
    />
    <Outlet />
  </>;
}
