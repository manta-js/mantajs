import { coreLabel, useCoreLocale } from "../i18n/core-labels";
import { Link } from "react-router-dom";
import { PermissionGuard } from "@medusajs/dashboard/hooks";
import { createDataTableColumnHelper } from "@medusajs/ui";
import { RemoteTable } from "./table";
import { date, type Row } from "../lib/api";

const column = createDataTableColumnHelper<Row>();
const createColumns = () => [
  column.accessor("name", {
    header: coreLabel("Name"),
    enableSorting: true,
    cell: ({ row }) => <Link className="text-ui-fg-interactive hover:underline" to={`/b2b/company-groups/${encodeURIComponent(row.original.id)}`}>{row.original.name}</Link>,
  }),
  column.accessor("description", { header: coreLabel("Description"), cell: ({ getValue }) => getValue() || "—", enableSorting: false }),
  column.accessor("created_at", { header: coreLabel("Created"), enableSorting: true, cell: ({ getValue }) => date(getValue()) }),
];

export function CompanyGroupsSection({ companyId, refreshKey = 0 }: { companyId: string; refreshKey?: number }) {
  useCoreLocale();
  return <PermissionGuard permission="b2b_company_group:read">
    <RemoteTable
      key={companyId}
      path={`/admin/b2b/company-groups?company_id=${encodeURIComponent(companyId)}`}
      collection="company_groups"
      title={coreLabel("Company groups")}
      description={coreLabel("Commercial groups this company belongs to.")}
      emptyState={{ heading: coreLabel("No company groups linked"), description: coreLabel("Add this company to a group from the company group's page.") }}
      columns={createColumns()}
      enableSorting
      refreshKey={refreshKey}
    />
  </PermissionGuard>;
}
