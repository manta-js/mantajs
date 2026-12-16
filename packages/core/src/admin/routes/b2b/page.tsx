import { DataTableStatusCell } from "../../components/native-table-status-cell";
import { coreLabel, useCoreLocale } from "../../i18n/core-labels";
import { PermissionGuard } from "@medusajs/dashboard/hooks";
import { defineRouteConfig } from "@medusajs/admin-sdk";
import { Buildings } from "@medusajs/icons";
import { getFormattedCountry } from "@medusajs/dashboard/lib";
import {
  Button,
  createDataTableColumnHelper,
  type DataTableFilter,
} from "@medusajs/ui";
import { Link, useNavigate } from "react-router-dom";
import { ErrorState, RemoteTable } from "../../components/table";
import { date, Row, useResource } from "../../lib/api";
const helper = createDataTableColumnHelper<Row>();
const createColumns = () => [
  helper.accessor("name", {
    header: coreLabel("Company"),
    enableSorting: true,
    cell: ({ row }) => (
      <Link
        to={`/b2b/companies/${row.original.id}`}
        className="block max-w-48 truncate text-ui-fg-base font-medium hover:underline"
        title={row.original.name}
      >
        {row.original.name}
      </Link>
    ),
  }),
  helper.accessor("status", {
    header: coreLabel("Status"),
    enableSorting: true,
    cell: ({ getValue }) => (
      <DataTableStatusCell color={getValue() === "active" ? "green" : "orange"}>
        {coreLabel(getValue() === "active" ? "Active" : "Suspended")}
      </DataTableStatusCell>
    ),
  }),
  helper.accessor("country_code", {
    header: coreLabel("Country"),
    cell: ({ getValue }) =>
      getFormattedCountry(getValue()?.toLowerCase()) || "—",
  }),
  helper.accessor("city", {
    header: coreLabel("City"),
    cell: ({ getValue }) => getValue() || "—",
  }),
  helper.accessor("currency_code", {
    header: coreLabel("Currency"),
    enableSorting: true,
    cell: ({ getValue }) => String(getValue()).toUpperCase(),
  }),
  helper.accessor("buyer_count", {
    header: coreLabel("Employees"),
    align: "right",
    cell: ({ getValue }) => getValue() ?? 0,
  }),
  helper.accessor("order_count", {
    header: coreLabel("Orders"),
    align: "right",
    cell: ({ getValue }) => getValue() ?? 0,
  }),
  helper.accessor("created_at", {
    header: coreLabel("Created"),
    enableSorting: true,
    sortAscLabel: coreLabel("Oldest first"),
    sortDescLabel: coreLabel("Newest first"),
    cell: ({ getValue }) => date(getValue()),
  }),
];
type FilterOptions = {
  countries: string[];
  cities: string[];
  currencies: string[];
};
const CompaniesPage = () => {
  useCoreLocale();
  const navigate = useNavigate();
  const options = useResource<FilterOptions>(
    "/admin/b2b/companies/filter-options",
  );
  const filters: DataTableFilter[] = [
    {
      id: "status",
      type: "radio",
      label: coreLabel("Status"),
      options: [
        { label: coreLabel("Active"), value: "active" },
        { label: coreLabel("Suspended"), value: "suspended" },
      ],
    },
    ...(options.data
      ? [
          {
            id: "country_code",
            type: "radio" as const,
            label: coreLabel("Country"),
            options: options.data.countries.map((value) => ({
              value,
              label: getFormattedCountry(value.toLowerCase()),
            })),
          },
          {
            id: "city",
            type: "radio" as const,
            label: coreLabel("City"),
            options: options.data.cities.map((value) => ({
              value,
              label: value,
            })),
          },
          {
            id: "currency_code",
            type: "radio" as const,
            label: coreLabel("Currency"),
            options: options.data.currencies.map((value) => ({
              value,
              label: value.toUpperCase(),
            })),
          },
        ]
      : []),
  ];
  return (
    <div className="flex flex-col gap-y-4">
      {options.error && (
        <ErrorState
          message={coreLabel("Country, city and currency filters could not be loaded.")}
          retry={options.refresh}
        />
      )}
      <RemoteTable
        path="/admin/b2b/companies"
        collection="companies"
        title={coreLabel("Companies")}
        description={coreLabel("Search by company, employee, email or city. Location filters use the billing address.")}
        columns={createColumns()}
        filters={filters}
        enableSorting
        pageSize={20}
        onRowClick={(row) => navigate(`/b2b/companies/${row.id}`)}
        actions={
          <PermissionGuard permission="b2b_company:create"><Button size="small" variant="secondary" asChild>
            <Link to="/b2b/companies/create">{coreLabel("Create company")}</Link>
          </Button></PermissionGuard>
        }
      />
    </div>
  );
};
const GuardedPage = () => <PermissionGuard permission="b2b_company:read"><CompaniesPage /></PermissionGuard>;
export default GuardedPage;
export const config = defineRouteConfig({ label: "B2B", icon: Buildings });
export const handle = {
  breadcrumb: () => "B2B",
  seo: () => ({ title: coreLabel("Companies") }),
};
