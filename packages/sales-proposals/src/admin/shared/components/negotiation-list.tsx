import { Button, StatusBadge, createDataTableColumnHelper } from "@medusajs/ui";
import { Link, Outlet, useNavigate } from "react-router-dom";
import { RemoteTable } from "./table";
import { date, label, money, useResource, type Row } from "../lib/api";

function AssigneeName({ id }: { id?: string | null }) {
  const result = useResource(
    id
      ? `/admin/users/${encodeURIComponent(id)}?fields=id,first_name,last_name,email`
      : null,
  );
  if (!id) return <>Unassigned</>;
  const user = result.data?.user;
  const name =
    user && [user.first_name, user.last_name].filter(Boolean).join(" ").trim();
  // A role that cannot read native users still gets a useful label, never a raw ID.
  return <>{name || user?.email || "Assigned teammate"}</>;
}

export type NegotiationKind = "sales-proposals" | "quote-requests";
export function NegotiationList({ kind }: { kind: NegotiationKind }) {
  const navigate = useNavigate();
  const helper = createDataTableColumnHelper<Row>();
  const columns = [
    helper.accessor("id", {
      header: "Reference",
      cell: ({ row }) => (
        <Link
          className="text-ui-fg-interactive"
          to={`/b2b/${kind}/${row.original.id}`}
        >
          {row.original.display_id
            ? `#${row.original.display_id}`
            : row.original.id}
        </Link>
      ),
    }),
    helper.accessor("company", {
      header: "Company",
      cell: ({ row }) =>
        row.original.company?.name ||
        row.original.company_name ||
        row.original.company_id,
    }),
    helper.accessor("status", {
      header: "Status",
      cell: ({ getValue }) => (
        <StatusBadge color={getValue() === "confirmed" ? "green" : "grey"}>
          {label(getValue())}
        </StatusBadge>
      ),
    }),
    helper.accessor("contact", {
      header: "Contact",
      cell: ({ row }) =>
        row.original.draft_order?.email ||
        row.original.customer?.email ||
        row.original.email ||
        "—",
    }),
    helper.accessor("total", {
      header: "Total",
      align: "right",
      cell: ({ row }) =>
        money(
          row.original.draft_order?.total ?? row.original.total,
          row.original.draft_order?.currency_code || row.original.currency_code,
        ),
    }),
    helper.accessor("revision", {
      header: "Revision",
      cell: ({ row }) =>
        `${row.original.revision}${row.original.revision_in_progress ? " · In progress" : ""}`,
    }),
    helper.accessor("assignee_user_id", {
      header: "Follow up owner",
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
      header: "Next action",
      cell: ({ row }) =>
        label(row.original.followup?.action || row.original.follow_up_action),
    }),
    helper.accessor("follow_up_due_at", {
      header: "Due",
      cell: ({ row }) =>
        date(row.original.followup?.due_at || row.original.follow_up_due_at),
    }),
    helper.accessor("created_at", {
      header: "Created",
      enableSorting: true,
      cell: ({ getValue }) => date(getValue()),
    }),
  ];
  const title =
    kind === "sales-proposals" ? "Sales proposals" : "Quote requests";
  return (
    <>
      <RemoteTable
        title={title}
        description={
          kind === "sales-proposals"
            ? "Merchant offers made available from native B2B drafts."
            : "Customer requests and their commercial follow-up."
        }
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
            label: "Status",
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
            ].map((value) => ({ value, label: label(value) })),
          },
          {
            id: "expected_actor",
            type: "radio",
            label: "Next actor",
            options: [
              { value: "merchant", label: "Merchant" },
              { value: "customer", label: "Customer" },
            ],
          },
        ]}
        onRowClick={(row) => navigate(`/b2b/${kind}/${row.id}`)}
        actions={
          kind === "sales-proposals" ? (
            <Button size="small" variant="secondary" asChild>
              <Link to="/b2b/draft-orders/create">Create proposal</Link>
            </Button>
          ) : undefined
        }
      />
      <Outlet />
    </>
  );
}
