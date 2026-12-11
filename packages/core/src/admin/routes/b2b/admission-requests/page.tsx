import { coreLabel, useCoreLocale } from "../../../i18n/core-labels";
import { PermissionGuard } from "@medusajs/dashboard/hooks";
import { defineRouteConfig } from "@medusajs/admin-sdk";
import { StatusBadge, createDataTableColumnHelper } from "@medusajs/ui";
import { Link, useNavigate } from "react-router-dom";
import { RemoteTable } from "../../../components/table";
import { Row, date } from "../../../lib/api";
const helper = createDataTableColumnHelper<Row>();
const createColumns = () => [
  helper.accessor("payload", { header: coreLabel("Company"), cell: ({ row }) => <Link className="font-medium hover:underline" to={`/b2b/admission-requests/${row.original.id}`}>{row.original.payload.legal_name}</Link> }),
  helper.accessor("payload.contact", { header: coreLabel("Applicant"), cell: ({ row }) => {
    const contact = row.original.payload?.contact;
    const name = [contact?.first_name, contact?.last_name].map(value => typeof value === "string" ? value.trim() : "").filter(Boolean).join(" ");
    return <span>{name || coreLabel("Unnamed applicant")}</span>;
  } }),
  helper.accessor("status", { header: coreLabel("Status"), enableSorting: true, cell: ({ getValue }) => <StatusBadge color={getValue() === "approved" ? "green" : getValue() === "pending" ? "orange" : "red"}>{coreLabel(String(getValue()).replace(/^./, c => c.toUpperCase()))}</StatusBadge> }),
  helper.accessor("created_at", { header: coreLabel("Requested"), enableSorting: true, cell: ({ getValue }) => date(getValue()) }),
];
const Admissions = () => {
  useCoreLocale();
  const navigate = useNavigate();
  return <RemoteTable onRowClick={row => navigate(`/b2b/admission-requests/${row.id}`)} title={coreLabel("Access requests")} description={coreLabel("Review company details before granting professional access. Approval adds the applicant to the company as an active buyer.")} path="/admin/b2b/admission-requests" collection="admission_requests" columns={createColumns()} pageSize={20} enableSearch enableSorting
    filters={[{ key: "status", label: coreLabel("Status"), type: "select", multiple: false, options: ["pending", "approved", "rejected"].map(value => ({ value, label: coreLabel(value[0].toUpperCase()+value.slice(1)) })) }]} />;
};
const GuardedPage = () => <PermissionGuard permission="b2b_company:read"><Admissions /></PermissionGuard>;
export default GuardedPage;

export const config = defineRouteConfig({ label: "b2b.core.access_requests", translationNs: "translation", permissions: ["b2b_company:read"], rank: 5 });
export const handle = { breadcrumb: () => coreLabel("Access requests") };
