import type {} from "../../../types/rbac";
import { Button, StatusBadge, createDataTableColumnHelper } from "@medusajs/ui";
import { Link, Outlet, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { usePermissions } from "@medusajs/dashboard/hooks";
import { negotiationIdentity } from "../lib/negotiation-identity";
import { RemoteTable } from "./table";
import { date, label, money, useResource, type Row } from "../lib/api";

function AssigneeName({ id }: { id?: string | null }) {
  const { t } = useTranslation();
  const canReadUsers = usePermissions().hasPermission("user:read");
  const result = useResource(
    id && canReadUsers
      ? `/admin/users/${encodeURIComponent(id)}?fields=id,first_name,last_name,email`
      : null,
  );
  if (!id) return <>{t("b2b.negotiations.unassigned", "Unassigned")}</>;
  const user = result.data?.user;
  const name =
    user && [user.first_name, user.last_name].filter(Boolean).join(" ").trim();
  // A role that cannot read native users still gets a useful label, never a raw ID.
  return <>{name || user?.email || t("b2b.negotiations.assignedTeammate", "Assigned teammate")}</>;
}

export type NegotiationKind = "sales-proposals" | "quote-requests";
export function NegotiationList({ kind }: { kind: NegotiationKind }) {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { hasPermission } = usePermissions();
  const canReadContact = hasPermission("customer:read");
  const canReadCompanies = hasPermission("b2b_company:read");
  const helper = createDataTableColumnHelper<Row>();
  const columns = [
    helper.accessor("id", {
      header: t("b2b.negotiations.reference", "Reference"),
      cell: ({ row }) => (
        <Link
          className="text-ui-fg-interactive"
          to={`/b2b/${kind}/${row.original.id}`}
        >
          {negotiationIdentity(row.original).reference}
        </Link>
      ),
    }),
    helper.accessor("company", {
      header: t("b2b.negotiations.company", "Company"),
      cell: ({ row }) => {
        const identity = negotiationIdentity(row.original);
        return identity.companyLink && canReadCompanies
          ? <Link className="text-ui-fg-interactive hover:underline" to={identity.companyLink} onClick={event => event.stopPropagation()}>{identity.company}</Link>
          : <span>{identity.company}</span>;
      },
    }),
    helper.accessor("status", {
      header: t("b2b.negotiations.statusLabel", "Status"),
      cell: ({ getValue }) => (
        <StatusBadge color={getValue() === "confirmed" ? "green" : "grey"}>
          {t(`b2b.negotiations.statuses.${getValue()}`, label(getValue()))}
        </StatusBadge>
      ),
    }),
    ...(canReadContact ? [
    helper.accessor("contact", {
      header: t("b2b.negotiations.contact", "Contact"),
      cell: ({ row }) => {
        const identity = negotiationIdentity(row.original);
        return <div className="flex flex-col"><span>{identity.contact}</span>{identity.email && <span className="text-ui-fg-subtle">{identity.email}</span>}</div>;
      },
    })
    ] : []),
    helper.accessor("total", {
      header: t("b2b.negotiations.total", "Total"),
      align: "right",
      cell: ({ row }) =>
        money(
          row.original.draft_order?.total ?? row.original.total,
          row.original.draft_order?.currency_code || row.original.currency_code,
        ),
    }),
    helper.accessor("revision", {
      header: t("b2b.negotiations.revision", "Revision"),
      cell: ({ row }) =>
        `${row.original.revision ?? "—"}${row.original.revision_in_progress ? ` · ${t("b2b.negotiations.inProgress", "In progress")}` : ""}`,
    }),
    helper.accessor("assignee_user_id", {
      header: t("b2b.negotiations.followUpOwner", "Follow up owner"),
      cell: ({ row }) => (
        <AssigneeName
          id={
            row.original.followup?.assignee_user_id ||
            row.original.assignee_user_id
          }
        />
      ),
    }),
    helper.accessor("follow_up_action", {
      header: t("b2b.negotiations.nextAction", "Next action"),
      cell: ({ row }) =>
        label(row.original.followup?.action || row.original.follow_up_action),
    }),
    helper.accessor("follow_up_due_at", {
      header: t("b2b.negotiations.due", "Due"),
      cell: ({ row }) =>
        date(row.original.followup?.due_at || row.original.follow_up_due_at),
    }),
    helper.accessor("created_at", {
      header: t("b2b.negotiations.created", "Created"),
      enableSorting: true,
      cell: ({ getValue }) => date(getValue()),
    }),
  ];
  const title =
    kind === "sales-proposals" ? t("b2b.negotiations.salesProposals", "Sales proposals") : t("b2b.negotiations.quoteRequests", "Quotations");
  return (
    <>
      <RemoteTable
        title={title}
        path={`/admin/b2b/${kind}`}
        collection={kind.replaceAll("-", "_")}
        columns={columns}
        pageSize={20}
        enableSorting
        enableColumnVisibility
        filters={[
          {
            id: "status",
            type: "radio",
            label: t("b2b.negotiations.statusLabel", "Status"),
            options: [
              "draft",
              "requested",
              "published",
              "changes_requested",
              "confirmed",
              "withdrawn",
              "cancelled",
              "customer_rejected",
              "merchant_rejected",
            ].map((value) => ({ value, label: t(`b2b.negotiations.statuses.${value}`, label(value)) })),
          },
          {
            id: "expected_actor",
            type: "radio",
            label: t("b2b.negotiations.nextActor", "Next actor"),
            options: [
              { value: "merchant", label: t("b2b.negotiations.merchant", "Merchant") },
              { value: "customer", label: t("b2b.negotiations.customer", "Customer") },
            ],
          },
        ]}
        onRowClick={(row) => navigate(`/b2b/${kind}/${row.id}`)}
        actions={
          kind === "sales-proposals" && hasPermission("order:create") ? (
            <Button size="small" variant="secondary" asChild>
              <Link to="/b2b/draft-orders/create">{t("b2b.negotiations.createProposal", "Create proposal")}</Link>
            </Button>
          ) : undefined
        }
      />
      <Outlet />
    </>
  );
}
