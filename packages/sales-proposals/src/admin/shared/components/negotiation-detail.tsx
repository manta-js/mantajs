import { useTranslation } from "react-i18next";
import { negotiationIdentity } from "../lib/negotiation-identity";
import { PermissionGuard, usePermissions } from "@medusajs/dashboard/hooks";
import { representativeName } from "@mantajs/core/admin-sales";
import { useEffect, useState, type ReactNode } from "react";
import {
  Badge,
  Button,
  Container,
  Drawer,
  Heading,
  Input,
  Label,
  Select,
  Skeleton,
  Text,
  Textarea,
  usePrompt,
} from "@medusajs/ui";
import { Link, Outlet, useParams } from "react-router-dom";
import {
  api,
  date,
  label,
  loadAssignees,
  useResource,
  type Row,
} from "../lib/api";
import { requestEmailDelivery } from "../lib/delivery-request";
import { OfferDocuments } from "./offer-documents";
import { CommercialSnapshot } from "./snapshot";
import { PaymentStatus } from "./payment-status";
import type { NegotiationKind } from "./negotiation-list";

function Card({
  title,
  children,
  action,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <Container>
      <div className="mb-4 flex items-center justify-between gap-4">
        <Heading level="h2">{title}</Heading>
        {action}
      </div>
      {children}
    </Container>
  );
}
function Activity({
  path,
  revision,
  privateNote,
  readOnly,
  onChanged,
}: {
  path: string;
  revision: number;
  privateNote?: boolean;
  readOnly?: boolean;
  onChanged?: () => void;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [page, setPage] = useState(0);
  const activity = useResource(`${path}?limit=20&offset=${page * 20}`);
  const rows: Row[] = activity.data?.[privateNote ? "notes" : "messages"] || [];
  return (
    <Card title={privateNote ? "Private notes" : "Messages"}>
      <Text size="small" className="mb-4 text-ui-fg-subtle">
        {privateNote
          ? "Only merchants can read these notes."
          : "Visible to the customer and your team."}
      </Text>
      {activity.error && <Text role="alert">{activity.error}</Text>}
      {activity.loading ? (
        <Skeleton className="h-16 w-full" />
      ) : rows.length ? (
        <ul className="mb-4 flex flex-col gap-4">
          {rows.map((row) => (
            <li key={row.id}>
              <Text size="small" className="text-ui-fg-subtle">
                {label(row.author_type || "Merchant")} · {date(row.created_at)}
              </Text>
              <Text className="whitespace-pre-wrap">{row.text}</Text>
            </li>
          ))}
        </ul>
      ) : (
        <Text className="mb-4">
          {privateNote ? "No private notes yet." : "No messages yet."}
        </Text>
      )}
      {(page > 0 || (activity.data?.count || 0) > 20) && (
        <div className="mb-4 flex gap-2">
          <Button
            size="small"
            variant="secondary"
            disabled={!page}
            onClick={() => setPage(page - 1)}
          >
            Previous
          </Button>
          <Button
            size="small"
            variant="secondary"
            disabled={(page + 1) * 20 >= (activity.data?.count || 0)}
            onClick={() => setPage(page + 1)}
          >
            Next
          </Button>
        </div>
      )}
      <form
        className="flex flex-col gap-3"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError("");
          try {
            await api(path, "POST", {
              text: text.trim(),
              ...(!privateNote ? { revision } : {}),
            });
            setText("");
            activity.refresh();
            onChanged?.();
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <Label htmlFor={privateNote ? "private-note" : "public-message"}>
          {privateNote ? "Add private note" : "Write a message"}
        </Label>
        <Textarea
          id={privateNote ? "private-note" : "public-message"}
          required
          maxLength={4000}
          disabled={readOnly}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        {error && (
          <Text role="alert" className="text-ui-fg-error">
            {error}
          </Text>
        )}
        <div>
          <Button
            size="small"
            variant="secondary"
            type="submit"
            isLoading={busy}
            disabled={readOnly || !text.trim()}
          >
            {privateNote ? "Add private note" : "Post message"}
          </Button>
        </div>
      </form>
    </Card>
  );
}

function Followup({
  path,
  companyId,
  onChanged,
}: {
  path: string;
  companyId: string;
  onChanged: () => void;
}) {
  const result = useResource(path);
  const sales = useResource("/admin/b2b/sales-representative-context");
  const known = Boolean(sales.data) || sales.status === 404;
  const users = useResource(
    known
      ? sales.data?.restricted
        ? `/admin/b2b/companies/${encodeURIComponent(companyId)}/sales-representatives`
        : "/admin/users?limit=100"
      : null,
    0,
    loadAssignees,
  );
  const candidates: Row[] = sales.data?.restricted
    ? (users.data?.sales_representatives || []).map((person: Row) => ({
        ...person,
        id: person.user_id,
      }))
    : users.data?.users || [];
  const [open, setOpen] = useState(false);
  const [owner, setOwner] = useState("");
  const [due, setDue] = useState("");
  const [action, setAction] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const followup = result.data?.followup;
  return (
    <Card
      title="Follow-up"
      action={
        <Button
          size="small"
          variant="transparent"
          disabled={!followup}
          onClick={() => {
            setOwner(followup.assignee_user_id || "");
            setDue(
              followup.due_at
                ? new Date(
                    new Date(followup.due_at).getTime() -
                      new Date(followup.due_at).getTimezoneOffset() * 60000,
                  )
                    .toISOString()
                    .slice(0, 16)
                : "",
            );
            setAction(followup.action || "");
            setOpen(true);
          }}
        >
          Edit
        </Button>
      }
    >
      {result.error && <Text role="alert">{result.error}</Text>}
      {sales.error && sales.status !== 404 && (
        <Text role="alert">{sales.error}</Text>
      )}
      {users.error && <Text role="alert">{users.error}</Text>}
      {result.loading ? (
        <Skeleton className="h-24 w-full" />
      ) : (
        <dl className="grid grid-cols-2 gap-3">
          <dt>Owner</dt>
          <dd>
            {candidates.find((u: Row) => u.id === followup?.assignee_user_id)
              ? representativeName(
                  candidates.find(
                    (u: Row) => u.id === followup?.assignee_user_id,
                  )!,
                )
              : followup?.assignee_user_id
                ? "Previous assignee"
                : "Unassigned"}
          </dd>
          <dt>Next actor</dt>
          <dd>{label(followup?.expected_actor)}</dd>
          <dt>Next action</dt>
          <dd>{label(followup?.action)}</dd>
          <dt>Due</dt>
          <dd>{date(followup?.due_at)}</dd>
          <dt>State</dt>
          <dd>{label(followup?.state)}</dd>
        </dl>
      )}
      <Drawer open={open} onOpenChange={setOpen}>
        <Drawer.Content>
          <form
            className="flex h-full flex-col"
            onSubmit={async (e) => {
              e.preventDefault();
              setBusy(true);
              setError("");
              try {
                await api(path, "POST", {
                  expected_version: followup.version,
                  assignee_user_id: owner || null,
                  due_at: due ? new Date(due).toISOString() : null,
                  ...(action ? { action } : {}),
                });
                result.refresh();
                setOpen(false);
                onChanged();
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <Drawer.Header>
              <Drawer.Title>Edit follow-up</Drawer.Title>
            </Drawer.Header>
            <Drawer.Body className="flex flex-col gap-4">
              <div>
                <Label htmlFor="owner">Owner</Label>
                <Select
                  value={owner || "unassigned"}
                  onValueChange={(value) =>
                    setOwner(value === "unassigned" ? "" : value)
                  }
                >
                  <Select.Trigger id="owner">
                    <Select.Value />
                  </Select.Trigger>
                  <Select.Content>
                    <Select.Item value="unassigned">Unassigned</Select.Item>
                    {owner &&
                      !candidates.some(
                        (person: Row) => person.id === owner,
                      ) && (
                        <Select.Item value={owner}>
                          Previous assignee
                        </Select.Item>
                      )}
                    {candidates.map((user: Row) => (
                      <Select.Item key={user.id} value={user.id}>
                        {representativeName(user)}
                      </Select.Item>
                    ))}
                  </Select.Content>
                </Select>
              </div>
              <div>
                <Label htmlFor="due">Due date</Label>
                <Input
                  id="due"
                  type="datetime-local"
                  value={due}
                  onChange={(e) => setDue(e.target.value)}
                />
              </div>
              {followup?.allowed_actions?.length > 0 && (
                <div>
                  <Label htmlFor="follow-up-action">Next action</Label>
                  <Select value={action || undefined} onValueChange={setAction}>
                    <Select.Trigger id="follow-up-action">
                      <Select.Value placeholder="Select action" />
                    </Select.Trigger>
                    <Select.Content>
                      {followup.allowed_actions.map((item: string) => (
                        <Select.Item key={item} value={item}>
                          {label(item)}
                        </Select.Item>
                      ))}
                    </Select.Content>
                  </Select>
                </div>
              )}
              {error && <Text role="alert">{error}</Text>}
            </Drawer.Body>
            <Drawer.Footer>
              <Button
                variant="secondary"
                type="button"
                onClick={() => setOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" isLoading={busy}>
                Save
              </Button>
            </Drawer.Footer>
          </form>
        </Drawer.Content>
      </Drawer>
    </Card>
  );
}

export function NegotiationDetail({ kind }: { kind: NegotiationKind }) {
  const { t } = useTranslation();
  const { hasPermission } = usePermissions();
  const canUpdate = hasPermission("order:update");
  const prompt = usePrompt();
  const { negotiation_id } = useParams();
  const result = useResource(`/admin/b2b/${kind}/${negotiation_id}`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [expiry, setExpiry] = useState<{ scope: string; value: string | null }>(
    { scope: "", value: null },
  );
  const [notice, setNotice] = useState("");
  const [refreshVersion, setRefreshVersion] = useState(0);
  if (result.error)
    return (
      <Container>
        <Text role="alert">{result.error}</Text>
        <Button onClick={result.refresh}>Retry</Button>
      </Container>
    );
  const p = result.data?.proposition;
  if (!p) return <Skeleton className="h-40 w-full" />;
  const expiryScope = `${p.id}:${p.revision}`;
  const editedExpiry = expiry.scope === expiryScope ? expiry.value : null;
  // Adjust only when the observed dossier/revision changes; never carry an
  // unsaved date into another dossier, including back-navigation.
  if (expiry.scope !== expiryScope)
    setExpiry({ scope: expiryScope, value: null });
  const expiryInput =
    editedExpiry !== null
      ? editedExpiry
      : p.expires_at
        ? new Date(
            new Date(p.expires_at).getTime() -
              new Date(p.expires_at).getTimezoneOffset() * 60000,
          )
            .toISOString()
            .slice(0, 16)
        : "";
  const canEdit = canUpdate && [
    "draft",
    "requested",
    "published",
    "changes_requested",
    "customer_rejected",
    "merchant_rejected",
  ].includes(p.status);
  const canMessage = canUpdate && ![
    "withdrawn",
    "cancelled",
    "customer_rejected",
    "merchant_rejected",
  ].includes(p.status);
  const scoped = `/admin/b2b/companies/${encodeURIComponent(p.company_id)}/propositions/${encodeURIComponent(p.id)}`;
  const base = `/b2b/${kind}/${p.id}`;
  const emailEnabled =
    (result.data?.delivery?.email_enabled ?? p.delivery?.email_enabled) ===
    true;
  const closed = [
    "confirmed",
    "withdrawn",
    "cancelled",
    "customer_rejected",
    "merchant_rejected",
  ].includes(p.status);
  async function act(action: string, body?: Record<string, unknown>) {
    if (
      ["withdraw", "reject", "cancel"].includes(action) &&
      !(await prompt({
        title:
          action === "cancel"
            ? "Cancel this request?"
            : action === "reject"
              ? "Reject this request?"
              : "Withdraw this proposal?",
        description:
          action === "cancel"
            ? "This permanently closes the request. The native draft and its history remain available."
            : "This closes the current offer. The native draft and its history remain available.",
        variant: "confirmation",
      }))
    )
      return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (action === "delivery-requests") {
        await requestEmailDelivery(`${scoped}/delivery-requests`, p.revision);
      } else {
        await api(`${scoped}/${action}`, "POST", {
          revision: p.revision,
          ...body,
        });
      }
      result.refresh();
      setRefreshVersion((v) => v + 1);
      setNotice(
        action === "publish"
          ? "Revision made available to the customer. No email was sent."
          : action === "delivery-requests"
            ? "Email delivery requested. Check the delivery status below."
            : "Negotiation updated",
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flex flex-col gap-4">
      <Container>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <Heading>
              {t(kind === "sales-proposals" ? "b2b.negotiations.salesProposal" : "b2b.negotiations.quotation", kind === "sales-proposals" ? "Sales proposal" : "Quotation")}{" "}
              {negotiationIdentity(p).reference}
            </Heading>
            <div className="mt-2 flex gap-2">
              <Badge>{label(p.status)}</Badge>
              <Badge>Revision {p.revision}</Badge>
              <PaymentStatus payment={p.payment} />
              {p.revision_in_progress && <Badge>Revision in progress</Badge>}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="small" variant="secondary" asChild>
              <Link to={`/b2b/${kind}`}>Back to list</Link>
            </Button>
            {canEdit && (
              <Button size="small" variant="secondary" asChild>
                <Link
                  to={`${base}/draft/${p.draft_order_id}${p.status === "draft" ? "" : "/items"}`}
                >
                  {p.status === "requested" ? "Prepare offer" : "Edit offer"}
                </Link>
              </Button>
            )}
            {p.order_id && (
              <Button size="small" variant="secondary" asChild>
                <Link to={`/b2b/orders/${p.order_id}`}>View order</Link>
              </Button>
            )}
          </div>
        </div>
        {error && (
          <Text role="alert" className="mt-4 text-ui-fg-error">
            {error}
          </Text>
        )}
        {notice && (
          <Text role="status" className="mt-4">
            {notice}
          </Text>
        )}
      </Container>
      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-3">
        <div className="flex flex-col gap-4 xl:col-span-2">
          <CommercialSnapshot snapshot={p.draft_order || {}} />
          {typeof p.change_request === "string" &&
            p.change_request.trim().length > 0 && (
              <Card title="Customer requested changes">
                <Text className="whitespace-pre-wrap">{p.change_request}</Text>
              </Card>
            )}
          <Card title="Publication">
            <Text size="small" className="mb-4">
              Publishing makes this revision available. Delivery by email is a
              separate request.
            </Text>
            <dl className="mb-4 grid grid-cols-2 gap-3">
              <dt>Current revision</dt>
              <dd>{p.revision}</dd>
              <dt>Expiry</dt>
              <dd>{date(p.expires_at)}</dd>
              <dt>Origin</dt>
              <dd>
                {p.origin === "customer"
                  ? "Customer request"
                  : "Merchant proposal"}
              </dd>
            </dl>
            <div className="flex flex-wrap items-end gap-3">
              {canUpdate && !closed && (
                <>
                  <div>
                    <Label htmlFor="publication-expiry">
                      Expiry (optional)
                    </Label>
                    <Input
                      id="publication-expiry"
                      type="datetime-local"
                      value={expiryInput}
                      onChange={(e) =>
                        setExpiry({ scope: expiryScope, value: e.target.value })
                      }
                    />
                    <Text size="small" className="text-ui-fg-subtle">
                      Clear the date to remove the expiry.
                    </Text>
                  </div>
                  <Button
                    size="small"
                    disabled={p.status !== "draft"}
                    isLoading={busy}
                    onClick={() =>
                      act("publish", {
                        expires_at:
                          editedExpiry === null
                            ? (p.expires_at ?? null)
                            : editedExpiry
                              ? new Date(editedExpiry).toISOString()
                              : null,
                      })
                    }
                  >
                    Make available
                  </Button>
                  <Button
                    size="small"
                    variant="secondary"
                    isLoading={busy}
                    onClick={() =>
                      act(kind === "quote-requests" ? "cancel" : "withdraw")
                    }
                  >
                    {kind === "quote-requests" ? "Cancel request" : "Withdraw"}
                  </Button>
                </>
              )}
              {canUpdate && p.status === "published" && (
                <>
                  <Button
                    size="small"
                    variant="secondary"
                    disabled={!emailEnabled}
                    onClick={() =>
                      act("delivery-requests", { channel: "email" })
                    }
                    isLoading={busy}
                  >
                    Request email delivery
                  </Button>
                </>
              )}
              <Button size="small" variant="secondary" asChild>
                <Link to={`${base}/print`} target="_blank" rel="noreferrer">
                  Print / save PDF
                </Link>
              </Button>
            </div>
            {!emailEnabled && (
              <Text size="small" className="mt-4 text-ui-fg-subtle">
                Email delivery is not configured. Published revisions remain
                available for manual sharing and printing.
              </Text>
            )}
          </Card>
          <OfferDocuments
            path={scoped}
            published={
              p.status === "published" ||
              (Array.isArray(p.history) &&
                p.history.some(
                  (entry: { action?: string }) => entry.action === "published",
                ))
            }
            revision={p.revision}
          />
          <DeliveryRequests
            path={`${scoped}/delivery-requests`}
            refreshKey={refreshVersion}
          />
          <Activity
            path={`${scoped}/messages`}
            revision={p.revision}
            readOnly={!canMessage}
            onChanged={() => {
              result.refresh();
              setRefreshVersion((v) => v + 1);
            }}
          />
          <Activity
            path={`${scoped}/notes`}
            revision={p.revision}
            privateNote
            readOnly={!canUpdate}
            onChanged={() => {
              result.refresh();
              setRefreshVersion((v) => v + 1);
            }}
          />
        </div>
        <div className="flex flex-col gap-4">
          <Card title="Company">
            {hasPermission("b2b_company:read") ? <Link className="text-ui-fg-interactive" to={`/b2b/companies/${encodeURIComponent(p.company_id)}`}>{p.company?.name || "—"}</Link> : <Text>{p.company?.name || "—"}</Text>}
            <PermissionGuard permission="customer:read"><Text className="mt-2">{negotiationIdentity(p).contact}</Text>{negotiationIdentity(p).email && <Text size="small" className="text-ui-fg-subtle">{negotiationIdentity(p).email}</Text>}</PermissionGuard>
            <Text size="small" className="mt-2 text-ui-fg-subtle">
              {p.order_id ? "Order" : "Draft order"}
              {p.draft_order?.display_id
                ? ` #${p.draft_order.display_id}`
                : " linked to this negotiation"}
            </Text>
          </Card>
          <PermissionGuard permission="order:update"><Followup
            companyId={p.company_id}
            onChanged={() => {
              result.refresh();
              setRefreshVersion((v) => v + 1);
            }}
            key={`followup-${p.id}-${p.revision}-${refreshVersion}`}
            path={`${scoped}/follow-up`}
          /></PermissionGuard>
          <Journal
            key={`journal-${p.id}-${p.revision}-${refreshVersion}`}
            path={`${scoped}/follow-up/journal`}
          />
        </div>
      </div>
      <Outlet />
    </div>
  );
}

function DeliveryRequests({
  path,
  refreshKey,
}: {
  path: string;
  refreshKey: number;
}) {
  const result = useResource(path, refreshKey);
  return (
    <Card title="Delivery requests">
      {result.error ? (
        <Text role="alert">{result.error}</Text>
      ) : result.loading ? (
        <Skeleton className="h-16 w-full" />
      ) : (result.data?.delivery_requests || []).length ? (
        <ul className="flex flex-col gap-3">
          {result.data!.delivery_requests.map((row: Row) => (
            <li key={row.id}>
              <Text>
                Revision {row.revision} · {label(row.channel)} ·{" "}
                {label(row.status || row.state)}
              </Text>
              <Text size="small" className="text-ui-fg-subtle">
                {date(row.created_at)}
              </Text>
              {row.last_error && <Text size="small">{row.last_error}</Text>}
            </li>
          ))}
        </ul>
      ) : (
        <Text>No email delivery has been requested.</Text>
      )}
    </Card>
  );
}
function Journal({ path }: { path: string }) {
  const [page, setPage] = useState<number | null>(null);
  const result = useResource(`${path}?limit=10&offset=${(page ?? 0) * 10}`);
  // The API is chronological. Start on its latest page, including after an
  // activity refresh, while preserving access to earlier history.
  useEffect(() => {
    if (page === null && result.data) {
      setPage(Math.max(0, Math.ceil((result.data.count || 0) / 10) - 1));
    }
  }, [page, result.data]);
  return (
    <Card title="Follow-up history">
      {result.error ? (
        <Text role="alert">{result.error}</Text>
      ) : result.loading || page === null || !result.data ? (
        <Skeleton className="h-24 w-full" />
      ) : (
        <>
          <ul className="flex flex-col gap-3">
            {(result.data?.entries || []).map((entry: Row) => (
              <li key={entry.id}>
                <Text size="small">{label(entry.fact || entry.kind)}</Text>
                <Text size="small" className="text-ui-fg-subtle">
                  {date(entry.created_at)} · {label(entry.actor_type)} ·
                  Revision {entry.revision}
                </Text>
              </li>
            ))}
          </ul>
          {!(result.data?.entries || []).length && (
            <Text>No activity yet.</Text>
          )}
          <div className="mt-4 flex gap-2">
            <Button
              size="small"
              variant="secondary"
              disabled={page === null || page === 0}
              onClick={() => setPage((page ?? 0) - 1)}
            >
              Previous
            </Button>
            <Button
              size="small"
              variant="secondary"
              disabled={
                page === null || (page + 1) * 10 >= (result.data?.count || 0)
              }
              onClick={() => setPage((page ?? 0) + 1)}
            >
              Next
            </Button>
          </div>
        </>
      )}
    </Card>
  );
}
