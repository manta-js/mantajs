import { defineRouteConfig } from "@medusajs/admin-sdk";
import { Buildings } from "@medusajs/icons";
import { getFormattedCountry } from "@medusajs/dashboard/lib";
import {
  Button,
  StatusBadge,
  createDataTableColumnHelper,
  type DataTableFilter,
} from "@medusajs/ui";
import { Link, useNavigate } from "react-router-dom";
import { ErrorState, RemoteTable } from "../../components/table";
import { date, Row, useResource } from "../../lib/api";
const helper = createDataTableColumnHelper<Row>();
const columns = [
  helper.accessor("name", {
    header: "Company",
    enableSorting: true,
    cell: ({ row }) => (
      <Link
        to={`/b2b/companies/${row.original.id}`}
        className="text-ui-fg-base font-medium hover:underline"
      >
        {row.original.name}
      </Link>
    ),
  }),
  helper.accessor("status", {
    header: "Status",
    enableSorting: true,
    cell: ({ getValue }) => (
      <StatusBadge color={getValue() === "active" ? "green" : "orange"}>
        {getValue() === "active" ? "Active" : "Suspended"}
      </StatusBadge>
    ),
  }),
  helper.accessor("country_code", {
    header: "Country",
    cell: ({ getValue }) =>
      getFormattedCountry(getValue()?.toLowerCase()) || "—",
  }),
  helper.accessor("city", {
    header: "City",
    cell: ({ getValue }) => getValue() || "—",
  }),
  helper.accessor("currency_code", {
    header: "Currency",
    enableSorting: true,
    cell: ({ getValue }) => String(getValue()).toUpperCase(),
  }),
  helper.accessor("buyer_count", {
    header: "Employees",
    align: "right",
    cell: ({ getValue }) => getValue() ?? 0,
  }),
  helper.accessor("order_count", {
    header: "Orders",
    align: "right",
    cell: ({ getValue }) => getValue() ?? 0,
  }),
  helper.accessor("created_at", {
    header: "Created",
    enableSorting: true,
    sortAscLabel: "Oldest first",
    sortDescLabel: "Newest first",
    cell: ({ getValue }) => date(getValue()),
  }),
];
type FilterOptions = {
  countries: string[];
  cities: string[];
  currencies: string[];
};
const CompaniesPage = () => {
  const navigate = useNavigate();
  const options = useResource<FilterOptions>(
    "/admin/b2b/companies/filter-options",
  );
  const filters: DataTableFilter[] = [
    {
      id: "status",
      type: "radio",
      label: "Status",
      options: [
        { label: "Active", value: "active" },
        { label: "Suspended", value: "suspended" },
      ],
    },
    ...(options.data
      ? [
          {
            id: "country_code",
            type: "radio" as const,
            label: "Country",
            options: options.data.countries.map((value) => ({
              value,
              label: getFormattedCountry(value.toLowerCase()),
            })),
          },
          {
            id: "city",
            type: "radio" as const,
            label: "City",
            options: options.data.cities.map((value) => ({
              value,
              label: value,
            })),
          },
          {
            id: "currency_code",
            type: "radio" as const,
            label: "Currency",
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
          message="Country, city and currency filters could not be loaded."
          retry={options.refresh}
        />
      )}
      <RemoteTable
        path="/admin/b2b/companies"
        collection="companies"
        title="Companies"
        description="Search by company, employee, email or city. Location filters use the billing address."
        columns={columns}
        filters={filters}
        enableSorting
        enableColumnVisibility
        pageSize={20}
        onRowClick={(row) => navigate(`/b2b/companies/${row.id}`)}
        actions={
          <Button size="small" variant="secondary" asChild>
            <Link to="/b2b/companies/create">Create company</Link>
          </Button>
        }
      />
    </div>
  );
};
export default CompaniesPage;
export const config = defineRouteConfig({ label: "B2B", icon: Buildings });
export const handle = {
  breadcrumb: () => "B2B",
  seo: () => ({ title: "Companies" }),
};
