import { salesIntent } from "../lib/table-state";
import { publishedVersions } from "../lib/proposal-history";
import { negotiationStatusColor } from "../lib/status-color";
import type {} from "../../../types/rbac";
import { Button, StatusBadge, createDataTableColumnHelper } from "@medusajs/ui";
import { Link, Outlet, useNavigate, useSearchParams, useMatches } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { usePermissions, useDate } from "@medusajs/dashboard/hooks";
import { negotiationIdentity } from "../lib/negotiation-identity";
import { RemoteTable } from "./table";
import { NegotiationBuyer, NegotiationBuyers } from "./negotiation-buyers";
import { label, money, useResource, type Row } from "../lib/api";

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
  return (
    <>
      {name ||
        user?.email ||
        t("b2b.negotiations.assignedTeammate", "Assigned teammate")}
    </>
  );
}

export function useSalesViewTitle() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const proposal = useMatches().map(match => (match.loaderData as { sales_proposal?: Row } | undefined)?.sales_proposal).find(Boolean);
  switch (proposal?.intent ?? salesIntent(params)) {
    case "quote": return t("b2b.menu.deskQuotes", "Quote requests");
    case "assistance": return t("b2b.menu.deskAssistance", "Assistance");
    default: return t("b2b.menu.salesProposals", "Proposals");
  }
}

export type NegotiationKind = "sales-proposals";
export function NegotiationList({ kind }: { kind: NegotiationKind }) {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { hasPermission } = usePermissions();
  const canReadContact = hasPermission("customer:read");
  const { getFullDate } = useDate();
  const helper = createDataTableColumnHelper<Row>();
  const settings = useResource("/admin/b2b/settings/sales-proposals");
  const columns = [
    helper.accessor("id", {
      header: t("b2b.negotiations.reference", "Reference"),
      cell: ({ row }) => (
        <span className="font-medium">
          {negotiationIdentity(row.original).reference}
        </span>
      ),
    }),
    helper.accessor("company", {
      header: t("b2b.negotiations.company", "Company"),
      cell: ({ row }) => {
        const identity = negotiationIdentity(row.original);
        return (
          <span className="block max-w-36 truncate" title={identity.company}>
            {identity.company}
          </span>
        );
      },
    }),
    helper.accessor("status", {
      header: t("b2b.negotiations.statusLabel", "Status"),
      cell: ({ getValue }) => (
        <StatusBadge color={negotiationStatusColor(String(getValue()))}>
          {t(`b2b.negotiations.statuses.${getValue()}`, label(getValue()))}
        </StatusBadge>
      ),
    }),
    ...(canReadContact
      ? [
          helper.accessor("contact", {
            header: t("b2b.negotiations.buyer", "Buyer"),
            cell: ({ row }) => <NegotiationBuyer row={row.original} />,
          }),
        ]
      : []),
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
      header: t("b2b.negotiations.version", "Version"),
      cell: ({ row }) =>
        `${publishedVersions(row.original.history).size || "—"}${row.original.revision_in_progress ? ` · ${t("b2b.negotiations.inProgress", "In progress")}` : ""}`,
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
        t(
          `b2b.negotiations.values.${row.original.followup?.action || row.original.follow_up_action}`,
          label(row.original.followup?.action || row.original.follow_up_action),
        ),
    }),
    helper.accessor("follow_up_due_at", {
      header: t("b2b.negotiations.due", "Due"),
      cell: ({ row }) => {
        const due = row.original.followup?.due_at || row.original.follow_up_due_at;
        return due ? getFullDate({ date: due, includeTime: true }) : "—";
      },
    }),
    helper.accessor("created_at", {
      header: t("b2b.negotiations.created", "Created"),
      enableSorting: true,
      cell: ({ getValue }) => (
        <span className="whitespace-nowrap">
          {getValue() ? getFullDate({ date: getValue() }) : "—"}
        </span>
      ),
    }),
  ];
  const title = useSalesViewTitle();
  const [params] = useSearchParams();
  const canCreate =
    salesIntent(params) === "prepared_order" &&
    settings.data?.sales_proposals?.merchant_initiated === true &&
    hasPermission("order:create");
  return (
    <>
      <RemoteTable
        title={title}
        path={`/admin/b2b/${kind}`}
        actions={
          canCreate ? (
            <Button size="small" variant="secondary" asChild>
              <Link to="/b2b/draft-orders/create">
                {t("b2b.negotiations.createProposal", "Prepare order")}
              </Link>
            </Button>
          ) : undefined
        }
        collection="sales_proposals"
        columns={columns}
        pageSize={20}
        wrapRows={(rows, table) => (
          <NegotiationBuyers rows={rows}>{table}</NegotiationBuyers>
        )}
        enableSorting
        enableColumnVisibility
        defaultColumnVisibility={{
          revision: false,
          assignee_user_id: false,
          follow_up_action: true,
          follow_up_due_at: false,
        }}
        filters={[
          {
            id: "status",
            type: "radio",
            label: t("b2b.negotiations.statusLabel", "Status"),
            options: [
              "draft",
              "requested",
              "changes_requested",
              "published",
              "confirmed",
              "cancelled",
              "withdrawn",
              "merchant_rejected",
              "customer_rejected",
            ].map((value) => ({
              value,
              label: t(`b2b.negotiations.statuses.${value}`, label(value)),
            })),
          },
          {
            id: "view",
            type: "radio",
            label: t("b2b.negotiations.view", "View"),
            options: [
              {
                value: "inbox",
                label: t("b2b.negotiations.inbox", "To review"),
              },
              { value: "sent", label: t("b2b.negotiations.sent", "Sent") },
              {
                value: "history",
                label: t("b2b.negotiations.history", "History"),
              },
            ],
          },
          {
            id: "expected_actor",
            type: "radio",
            label: t("b2b.negotiations.expectedActor", "Next to act"),
            options: [
              {
                value: "merchant",
                label: t("b2b.negotiations.merchant", "Merchant"),
              },
              {
                value: "customer",
                label: t("b2b.negotiations.customer", "Customer"),
              },
            ],
          },
          {
            id: "origin",
            type: "radio",
            label: t("b2b.negotiations.copy.origin", "Origin"),
            options: [
              {
                value: "merchant",
                label: t("b2b.negotiations.merchant", "Merchant"),
              },
              {
                value: "customer",
                label: t("b2b.negotiations.customer", "Customer"),
              },
            ],
          },
        ]}
        onRowClick={(row) => navigate(`/b2b/${kind}/${row.id}?intent=${salesIntent(params)}`)}
      />

      <Outlet />
    </>
  );
}
