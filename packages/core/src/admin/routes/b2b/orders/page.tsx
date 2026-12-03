import { useState } from "react";
import { defineRouteConfig } from "@medusajs/admin-sdk";
import {
  Button,
  Container,
  StatusBadge,
  Text,
  createDataTableColumnHelper,
} from "@medusajs/ui";
import { Link, Outlet, useNavigate } from "react-router-dom";
import { ResourcePicker } from "../../../components/resource-picker";
import { RemoteTable } from "../../../components/table";
import { date, query, Row } from "../../../lib/api";
const helper = createDataTableColumnHelper<Row>();
const money = (amount: unknown, currency: string) =>
  new Intl.NumberFormat("en", {
    style: "currency",
    currency: currency || "eur",
  }).format(Number(amount || 0));
const status = (value: unknown) =>
  String(value || "pending").replaceAll("_", " ");
const columns = [
  helper.accessor("display_id", {
    header: "Order",
    cell: ({ getValue }) => `#${getValue()}`,
  }),
  helper.accessor("company", {
    header: "Company",
    cell: ({ row }) => (
      <Link
        to={`/b2b/orders/${row.original.id}`}
        className="font-medium hover:underline"
      >
        {row.original.b2b_context?.snapshot?.company?.name ||
          row.original.company?.name ||
          "Company"}
      </Link>
    ),
  }),
  helper.accessor("email", {
    header: "Contact",
    cell: ({ row }) =>
      row.original.b2b_context?.snapshot?.contact_email ||
      row.original.email ||
      "Merchant order",
  }),
  helper.accessor("status", {
    header: "Status",
    cell: ({ getValue }) => (
      <StatusBadge
        color={
          getValue() === "canceled"
            ? "red"
            : getValue() === "completed"
              ? "green"
              : "orange"
        }
      >
        {status(getValue())}
      </StatusBadge>
    ),
  }),
  helper.accessor("payment_status", {
    header: "Payment",
    cell: ({ getValue }) => status(getValue()),
  }),
  helper.accessor("fulfillment_status", {
    header: "Fulfillment",
    cell: ({ getValue }) => status(getValue()),
  }),
  helper.accessor("total", {
    header: "Total",
    align: "right",
    cell: ({ row }) => money(row.original.total, row.original.currency_code),
  }),
  helper.accessor("created_at", {
    header: "Created",
    enableSorting: true,
    cell: ({ getValue }) => date(getValue()),
  }),
];
const B2BOrders = () => {
  const navigate = useNavigate();
  const [companies, setCompanies] = useState<Row[]>([]);
  const [filterOpen, setFilterOpen] = useState(false);
  const companyId = companies[0]?.id;
  return (
    <div className="flex flex-col gap-y-4">
      <Container className="flex flex-col gap-y-3 py-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Text size="small" className="text-ui-fg-subtle">
            Company purchases only. The native Orders list contains personal
            purchases.
          </Text>
          <Button
            size="small"
            variant="secondary"
            onClick={() => setFilterOpen((value) => !value)}
          >
            {companyId ? `Company: ${companies[0].name}` : "Filter by company"}
          </Button>
        </div>
        {filterOpen && (
          <ResourcePicker
            path="/admin/b2b/companies"
            collection="companies"
            label="Companies"
            selected={companies}
            onChange={setCompanies}
          />
        )}
      </Container>
      <RemoteTable
        key={companyId || "all"}
        path={`/admin/b2b/orders${companyId ? `?company_id=${encodeURIComponent(companyId)}` : ""}`}
        collection="orders"
        title="Orders"
        description="View orders placed for a company."
        columns={columns}
        enableSorting
        enableColumnVisibility
        pageSize={20}
        filters={[
          {
            id: "status",
            type: "radio",
            label: "Status",
            options: [
              { label: "Pending", value: "pending" },
              { label: "Completed", value: "completed" },
              { label: "Canceled", value: "canceled" },
              { label: "Archived", value: "archived" },
            ],
          },
        ]}
        onRowClick={(row) => navigate(`/b2b/orders/${row.id}`)}
        actions={(params) => {
          const exportQuery = query({
            ...params,
            ...(companyId ? { company_id: companyId } : {}),
          });
          return (
            <div className="flex gap-2">
              <Button size="small" variant="secondary" asChild>
                <Link to={`/b2b/orders/export${exportQuery ? `?${exportQuery}` : ""}`}>
                  Export
                </Link>
              </Button>
              <Button size="small" variant="secondary" asChild>
                <Link to="/b2b/orders/create">Create order</Link>
              </Button>
            </div>
          );
        }}
      />
      <Outlet />
    </div>
  );
};
export default B2BOrders;
export const config = defineRouteConfig({ label: "Orders", rank: 1 });
export const handle = {
  breadcrumb: () => "Orders",
  seo: () => ({ title: "Orders" }),
};
