import { useState } from "react";
import { defineRouteConfig } from "@medusajs/admin-sdk";
import { Button, createDataTableColumnHelper } from "@medusajs/ui";
import { Link, useNavigate } from "react-router-dom";
import { CompanyGroupEditor } from "../../../components/company-group-editor";
import { RemoteTable } from "../../../components/table";
import { date, Row } from "../../../lib/api";
const helper = createDataTableColumnHelper<Row>();
const columns = [
  helper.accessor("name", {
    header: "Company group",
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
    header: "Description",
    cell: ({ getValue }) => getValue() || "—",
  }),
  helper.accessor("created_at", {
    header: "Created",
    enableSorting: true,
    cell: ({ getValue }) => date(getValue()),
  }),
];
const CompanyGroups = () => {
  const [creating, setCreating] = useState(false);
  const navigate = useNavigate();
  return (
    <div className="flex flex-col gap-y-4">
      <RemoteTable
        title="Company groups"
        description="Group companies to target price lists and promotions."
        path="/admin/b2b/company-groups"
        collection="company_groups"
        columns={columns}
        enableSorting
        pageSize={20}
        onRowClick={(row) => navigate(`/b2b/company-groups/${row.id}`)}
        actions={
          <Button
            size="small"
            variant="secondary"
            onClick={() => setCreating(true)}
          >
            Create company group
          </Button>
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
export default CompanyGroups;
export const config = defineRouteConfig({ label: "Company groups", rank: 4 });
export const handle = {
  breadcrumb: () => "Company groups",
  seo: () => ({ title: "Company groups" }),
};
