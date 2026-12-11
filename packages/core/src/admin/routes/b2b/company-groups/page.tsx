import { coreLabel, useCoreLocale } from "../../../i18n/core-labels";
import { PermissionGuard } from "@medusajs/dashboard/hooks";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { defineRouteConfig } from "@medusajs/admin-sdk";
import { Button, createDataTableColumnHelper } from "@medusajs/ui";
import { Link, useNavigate } from "react-router-dom";
import { CompanyGroupEditor } from "../../../components/company-group-editor";
import { RemoteTable } from "../../../components/table";
import { date, Row } from "../../../lib/api";
const helper = createDataTableColumnHelper<Row>();
const createColumns = () => [
  helper.accessor("name", {
    header: coreLabel("Company group"),
    enableSorting: true,
    cell: ({ row }) => (
      <Link
        className="font-medium hover:underline"
        to={`/b2b/company-groups/${row.original.id}`}
      >
        {row.original.name}
      </Link>
    ),
  }),
  helper.accessor("description", {
    header: coreLabel("Description"),
    cell: ({ getValue }) => getValue() || "—",
  }),
  helper.accessor("created_at", {
    header: coreLabel("Created"),
    enableSorting: true,
    cell: ({ getValue }) => date(getValue()),
  }),
];
const CompanyGroups = () => {
  useCoreLocale();
  const { t } = useTranslation();
  const [creating, setCreating] = useState(false);
  const navigate = useNavigate();
  return (
    <div className="flex flex-col gap-y-4">
      <RemoteTable
        title={coreLabel("Company groups")}
        description={coreLabel("Group companies to target price lists and promotions.")}
        path="/admin/b2b/company-groups"
        collection="company_groups"
        columns={createColumns()}
        enableSorting
        pageSize={20}
        filters={[
          { key: "created_at", label: coreLabel("Created"), type: "date" },
          { key: "updated_at", label: t("b2b.orders.updated"), type: "date" },
        ]}
        onRowClick={(row) => navigate(`/b2b/company-groups/${row.id}`)}
        actions={
          <PermissionGuard permission="b2b_company_group:create"><Button
            size="small"
            variant="secondary"
            onClick={() => setCreating(true)}
          >
            {coreLabel("Create company group")}
          </Button></PermissionGuard>
        }
      />
      {creating && (
        <CompanyGroupEditor
          onClose={() => setCreating(false)}
          onSaved={(group) => navigate(`/b2b/company-groups/${group.id}`)}
        />
      )}
    </div>
  );
};
const GuardedPage = () => <PermissionGuard permission="b2b_company_group:read"><CompanyGroups /></PermissionGuard>;
export default GuardedPage;
export const config = defineRouteConfig({ label: "b2b.core.company_groups", translationNs: "translation", permissions: ["b2b_company_group:read"], rank: 4 });
export const handle = {
  breadcrumb: () => coreLabel("Company groups"),
  seo: () => ({ title: coreLabel("Company groups") }),
};
