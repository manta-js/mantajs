import { defineRouteConfig } from "@medusajs/admin-sdk";
import { createDataTableColumnHelper } from "@medusajs/ui";
import { Link } from "react-router-dom";
import { RemoteTable } from "../../../components/table";
import { Row, date } from "../../../lib/api";
const helper = createDataTableColumnHelper<Row>();
const columns = [
  helper.accessor("payload", { header: "Company", cell: ({ row }) => <Link className="font-medium hover:underline" to={`/b2b/admission-requests/${row.original.id}`}>{row.original.payload.legal_name}</Link> }),
  helper.accessor("status", { header: "Review status" }),
  helper.accessor("created_at", { header: "Requested", cell: ({ getValue }) => date(getValue()) }),
];
const Admissions = () => {
  return <RemoteTable title="Company admission requests" description="Review company details before granting professional access. Approval prepares an invitation; only acceptance activates a Buyer." path="/admin/b2b/admission-requests" collection="admission_requests" columns={columns} pageSize={20} enableSearch={false} />;
};
export default Admissions;

export const config = defineRouteConfig({ label: "Admission requests", rank: 5 });
export const handle = { breadcrumb: () => "Admission requests" };
