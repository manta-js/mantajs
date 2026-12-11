import { coreLabel, useCoreLocale } from "../../../i18n/core-labels";
import { PermissionGuard } from "@medusajs/dashboard/hooks";
import { defineRouteConfig } from "@medusajs/admin-sdk";
import { StatusBadge, createDataTableColumnHelper } from "@medusajs/ui";
import { Link } from "react-router-dom";
import { RemoteTable } from "../../../components/table";
import { Row, date } from "../../../lib/api";
const helper = createDataTableColumnHelper<Row>();
const columns = [
  helper.accessor("payload", { header: () => coreLabel("Company"), cell: ({ row }) => <Link className="font-medium hover:underline" to={`/b2b/admission-requests/${row.original.id}`}>{row.original.payload.legal_name}</Link> }),
  helper.accessor("payload.contact", { header: () => coreLabel("Applicant"), cell: ({ row }) => <div><div>{[row.original.payload.contact.first_name, row.original.payload.contact.last_name].filter(Boolean).join(" ") || row.original.payload.contact.email}</div><div className="text-ui-fg-subtle">{row.original.payload.contact.email}</div></div> }),
  helper.accessor("status", { header: () => coreLabel("Status"), cell: ({ getValue }) => <StatusBadge color={getValue() === "approved" ? "green" : getValue() === "pending" ? "orange" : "red"}>{coreLabel(String(getValue()).replace(/^./, c => c.toUpperCase()))}</StatusBadge> }),
  helper.accessor("created_at", { header: () => coreLabel("Requested"), cell: ({ getValue }) => date(getValue()) }),
];
const Admissions = () => {
  useCoreLocale();
  return <RemoteTable title={coreLabel("Access requests")} description={coreLabel("Review company details before granting professional access. Approval adds the applicant to the company as an active buyer.")} path="/admin/b2b/admission-requests" collection="admission_requests" columns={columns} pageSize={20} enableSearch={false} />;
};
const GuardedPage = () => <PermissionGuard permission="b2b_company:read"><Admissions /></PermissionGuard>;
export default GuardedPage;

export const config = defineRouteConfig({ label: "b2b.core.access_requests", translationNs: "translation", permissions: ["b2b_company:read"], rank: 5 });
export const handle = { breadcrumb: () => coreLabel("Access requests") };
