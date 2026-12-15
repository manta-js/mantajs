import { negotiationStatusColor } from "../lib/status-color";
import { useTranslation } from "react-i18next";
import { negotiationIdentity } from "../lib/negotiation-identity";
import { PermissionGuard, usePermissions } from "@medusajs/dashboard/hooks";
import { representativeName } from "@mantajs/core/admin-sales";
import { useEffect, useState, type ReactNode } from "react";
import {
  Badge,
  StatusBadge,
  Button,
  Container,
  Copy,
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
import { ActionMenu, SectionRow } from "@medusajs/dashboard/components";
import { PencilSquare, XCircle, ArrowUpRightOnBox, DocumentText, Envelope } from "@medusajs/icons";
import { Link, Outlet, useParams, useHref } from "react-router-dom";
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
import { ProposalDocument } from "./proposal-document";
import { PaymentStatus } from "./payment-status";
import type { NegotiationKind } from "./negotiation-list";

function Card({
  title,
  children,
  action,
  rows = false,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
  rows?: boolean;
}) {
  return (
    <Container className="p-0">
      <div className="flex items-center justify-between px-6 py-4">
        <Heading level="h2">{title}</Heading>
        {action}
      </div>
      {rows ? children : <div className="px-6 pb-6">{children}</div>}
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
  const { t } = useTranslation();
  const translatedLabel = (value: unknown) => t(`b2b.negotiations.values.${String(value)}`, label(value));
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [page, setPage] = useState(0);
  const activity = useResource(`${path}?limit=20&offset=${page * 20}`);
  const rows: Row[] = activity.data?.[privateNote ? "notes" : "messages"] || [];
  return (
    <Card title={privateNote ? t("b2b.negotiations.copy.privateNotes", "Private notes") : t("b2b.negotiations.copy.messages", "Messages")}>
      <Text size="small" className="mb-4 text-ui-fg-subtle">
        {privateNote
          ? t("b2b.negotiations.copy.onlyMerchantsCanReadTheseNotes", "Only merchants can read these notes.")
          : t("b2b.negotiations.copy.visibleToTheCustomerAndYourTeam", "Visible to the customer and your team.")}
      </Text>
      {activity.error && <Text role="alert">{activity.error}</Text>}
      {activity.loading ? (
        <Skeleton className="h-16 w-full" />
      ) : rows.length ? (
        <ul className="mb-4 flex flex-col gap-4">
          {rows.map((row) => (
            <li key={row.id}>
              <Text size="small" className="text-ui-fg-subtle">
                {translatedLabel(row.author_type || t("b2b.negotiations.copy.merchant", "Merchant"))} · {date(row.created_at)}
              </Text>
              <Text size="small" className="whitespace-pre-wrap">{row.text}</Text>
            </li>
          ))}
        </ul>
      ) : (
        <Text size="small" className="mb-4">
          {privateNote ? t("b2b.negotiations.copy.noPrivateNotesYet", "No private notes yet.") : t("b2b.negotiations.copy.noMessagesYet", "No messages yet.")}
        </Text>
      )}
      {(page > 0 || (activity.data?.count || 0) > 20) && (
        <div className="mb-4 flex gap-2">
          <Button
            size="small"
            variant="secondary"
            disabled={!page}
            onClick={() => setPage(page - 1)}
          >{t("b2b.negotiations.copy.previous", "Previous")}</Button>
          <Button
            size="small"
            variant="secondary"
            disabled={(page + 1) * 20 >= (activity.data?.count || 0)}
            onClick={() => setPage(page + 1)}
          >{t("b2b.negotiations.copy.next", "Next")}</Button>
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
          {privateNote ? t("b2b.negotiations.copy.addPrivateNote", "Add private note") : t("b2b.negotiations.copy.writeAMessage", "Write a message")}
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
            {privateNote ? t("b2b.negotiations.copy.addPrivateNote", "Add private note") : t("b2b.negotiations.copy.postMessage", "Post message")}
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
  const { t } = useTranslation();
  const translatedLabel = (value: unknown) => t(`b2b.negotiations.values.${String(value)}`, label(value));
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
      title={t("b2b.negotiations.copy.followUp", "Follow-up")}
      rows
      action={<ActionMenu groups={[{ actions: [{ label: t("b2b.negotiations.copy.edit", "Edit"), icon: <PencilSquare />, disabled: !followup, onClick: () => {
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
          } }] }]} />}
    >
      {result.error && <Text role="alert">{result.error}</Text>}
      {sales.error && sales.status !== 404 && (
        <Text role="alert">{sales.error}</Text>
      )}
      {users.error && <Text role="alert">{users.error}</Text>}
      {result.loading ? (
        <Skeleton className="h-24 w-full" />
      ) : (
        <>
          <SectionRow title={t("b2b.negotiations.copy.owner", "Owner")} value={candidates.find((u: Row) => u.id === followup?.assignee_user_id) ? representativeName(candidates.find((u: Row) => u.id === followup?.assignee_user_id)!) : followup?.assignee_user_id ? t("b2b.negotiations.copy.previousAssignee", "Previous assignee") : t("b2b.negotiations.copy.unassigned", "Unassigned")} />
          <SectionRow title={t("b2b.negotiations.copy.nextActor", "Next actor")} value={translatedLabel(followup?.expected_actor)} />
          <SectionRow title={t("b2b.negotiations.copy.nextAction", "Next action")} value={translatedLabel(followup?.action)} />
          <SectionRow title={t("b2b.negotiations.copy.due", "Due")} value={date(followup?.due_at)} />
          <SectionRow title={t("b2b.negotiations.copy.state", "State")} value={translatedLabel(followup?.state)} />
        </>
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
              <Drawer.Title>{t("b2b.negotiations.copy.editFollowUp", "Edit follow-up")}</Drawer.Title>
            </Drawer.Header>
            <Drawer.Body className="flex flex-col gap-4">
              <div>
                <Label htmlFor="owner">{t("b2b.negotiations.copy.owner", "Owner")}</Label>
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
                    <Select.Item value="unassigned">{t("b2b.negotiations.copy.unassigned", "Unassigned")}</Select.Item>
                    {owner &&
                      !candidates.some(
                        (person: Row) => person.id === owner,
                      ) && (
                        <Select.Item value={owner}>{t("b2b.negotiations.copy.previousAssignee", "Previous assignee")}</Select.Item>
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
                <Label htmlFor="due">{t("b2b.negotiations.copy.dueDate", "Due date")}</Label>
                <Input
                  id="due"
                  type="datetime-local"
                  value={due}
                  onChange={(e) => setDue(e.target.value)}
                />
              </div>
              {followup?.allowed_actions?.length > 0 && (
                <div>
                  <Label htmlFor="follow-up-action">{t("b2b.negotiations.copy.nextAction", "Next action")}</Label>
                  <Select value={action || undefined} onValueChange={setAction}>
                    <Select.Trigger id="follow-up-action">
                      <Select.Value placeholder={t("b2b.negotiations.copy.selectAction", "Select action")} />
                    </Select.Trigger>
                    <Select.Content>
                      {followup.allowed_actions.map((item: string) => (
                        <Select.Item key={item} value={item}>
                          {translatedLabel(item)}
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
              >{t("b2b.negotiations.copy.cancel", "Cancel")}</Button>
              <Button type="submit" isLoading={busy}>{t("b2b.negotiations.copy.save", "Save")}</Button>
            </Drawer.Footer>
          </form>
        </Drawer.Content>
      </Drawer>
    </Card>
  );
}

export function NegotiationDetail({ kind }: { kind: NegotiationKind }) {
  const { t } = useTranslation();
  const translatedLabel = (value: unknown) => t(`b2b.negotiations.values.${String(value)}`, label(value));
  const { hasPermission } = usePermissions();
  const canUpdate = hasPermission("order:update");
  const prompt = usePrompt();
  const { negotiation_id } = useParams();
  const printHref = useHref(`/b2b/${kind}/${encodeURIComponent(negotiation_id || "")}/print`);
  const result = useResource(`/admin/b2b/${kind}/${negotiation_id}`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [expiry, setExpiry] = useState<{ scope: string; value: string | null }>(
    { scope: "", value: null },
  );
  const [publicationOpen, setPublicationOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const [refreshVersion, setRefreshVersion] = useState(0);
  if (result.error)
    return (
      <Container>
        <Text role="alert">{result.error}</Text>
        <Button onClick={result.refresh}>{t("b2b.negotiations.copy.retry", "Retry")}</Button>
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
  const canConvert = kind === "sales-proposals" && canUpdate &&
    p.status === "published" && !p.revision_in_progress &&
    Number.isSafeInteger(p.draft_order?.version) && p.draft_order.version > 0;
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
            ? t("b2b.negotiations.copy.cancelThisRequest", "Cancel this request?")
            : action === "reject"
              ? t("b2b.negotiations.copy.rejectThisRequest", "Reject this request?")
              : t("b2b.negotiations.copy.withdrawThisProposal", "Withdraw this proposal?"),
        description:
          action === "cancel"
            ? t("b2b.negotiations.copy.thisPermanentlyClosesTheRequestTheNativeDraftAndItsHistoryRemainAvailable", "This permanently closes the request. The native draft and its history remain available.")
            : t("b2b.negotiations.copy.thisClosesTheCurrentOfferTheNativeDraftAndItsHistoryRemainAvailable", "This closes the current offer. The native draft and its history remain available."),
        variant: "confirmation",
      }))
    )
      return;
    if (action === "convert-to-order" && !(await prompt({
      title: t("b2b.negotiations.copy.convertToOrder", "Convert to order"),
      description: t("b2b.negotiations.copy.convertToOrderHint", "Create an unpaid order from this published proposal. Payment is handled on the order."),
      variant: "confirmation",
    }))) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (action === "delivery-requests") {
        await requestEmailDelivery(`${scoped}/delivery-requests`, p.revision);
      } else {
        await api(action === "convert-to-order"
          ? `/admin/b2b/sales-proposals/${encodeURIComponent(p.id)}/convert-to-order`
          : `${scoped}/${action}`, "POST", {
          revision: p.revision,
          ...body,
        });
      }
      if (action === "publish") setPublicationOpen(false);
      result.refresh();
      setRefreshVersion((v) => v + 1);
      setNotice(
        action === "publish"
          ? t("b2b.negotiations.copy.revisionMadeAvailableToTheCustomerNoEmailWasSent", "Revision made available to the customer. No email was sent.")
          : action === "delivery-requests"
            ? t("b2b.negotiations.copy.emailDeliveryRequestedCheckTheDeliveryStatusBelow", "Email delivery requested. Check the delivery status below.")
            : t("b2b.negotiations.copy.negotiationUpdated", "Negotiation updated"),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const legacyHeading = (
    <Container>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Heading>
            {t(kind === "sales-proposals" ? "b2b.negotiations.salesProposal" : "b2b.negotiations.quotation", kind === "sales-proposals" ? "Sales proposal" : "Quotation")}{" "}
            {negotiationIdentity(p).reference}
          </Heading>
          <div className="mt-2 flex gap-2">
            <Badge>{translatedLabel(p.status)}</Badge>
            <Badge>{t("b2b.negotiations.revision", "Revision")} {p.revision}</Badge>
            <PaymentStatus payment={p.payment} />
            {p.revision_in_progress && <Badge>{t("b2b.negotiations.copy.revisionInProgress", "Revision in progress")}</Badge>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="small" variant="secondary" asChild>
            <Link to={`/b2b/${kind}`}>{t("b2b.negotiations.copy.backToList", "Back to list")}</Link>
          </Button>
          {canEdit && (
            <Button size="small" variant="secondary" asChild>
              <Link
                to={`${base}/draft/${p.draft_order_id}${p.status === "draft" ? "" : "/items"}`}
              >
                {p.status === "requested" ? t("b2b.negotiations.copy.prepareOffer", "Prepare offer") : t("b2b.negotiations.copy.editOffer", "Edit offer")}
              </Link>
            </Button>
          )}
          {canConvert && (
            <Button
              size="small"
              variant="secondary"
              isLoading={busy}
              onClick={() => act("convert-to-order", { draft_version: p.draft_order.version })}
            >{t("b2b.negotiations.copy.convertToOrder", "Convert to order")}</Button>
          )}
          {p.order_id && (
            <Button size="small" variant="secondary" asChild>
              <Link to={`/b2b/orders/${p.order_id}`}>{t("b2b.negotiations.copy.viewOrder", "View order")}</Link>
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
  );
  const nativeHeading = (
    <Container className="p-0">
      <div className="flex items-center justify-between px-6 py-4">
        <div className="flex flex-col gap-y-1">
          <div className="flex items-center gap-x-2"><Heading>{negotiationIdentity(p).reference}</Heading><Copy content={negotiationIdentity(p).reference} /></div>
          {p.created_at && <Text size="small" className="text-ui-fg-subtle">{date(p.created_at)}{p.draft_order?.sales_channel?.name ? ` · ${p.draft_order.sales_channel.name}` : ""}</Text>}
          <div className="flex items-center gap-x-2">
            <StatusBadge color={negotiationStatusColor(p.status)}>{t(`b2b.negotiations.statuses.${p.status}`, label(p.status))}</StatusBadge>
            <Text size="small" className="text-ui-fg-subtle">{t("b2b.negotiations.revision", "Revision")} {p.revision}</Text>
            <PaymentStatus payment={p.payment} />
            {p.revision_in_progress && <Text size="small" className="text-ui-fg-subtle">{t("b2b.negotiations.copy.revisionInProgress", "Revision in progress")}</Text>}
          </div>
        </div>
        <ActionMenu groups={[{ actions: [
          ...(canEdit ? [{ label: t("b2b.negotiations.copy.editOffer", "Edit offer"), icon: <PencilSquare />, to: `${base}/draft/${p.draft_order_id}${p.status === "draft" ? "" : "/items"}` }] : []),
          ...(canUpdate && p.status === "draft" ? [{ label: t("b2b.negotiations.copy.makeAvailable", "Make available"), icon: <ArrowUpRightOnBox />, disabled: busy, onClick: () => setPublicationOpen(true) }] : []),
          ...(canUpdate && p.status === "published" ? [{ label: t("b2b.negotiations.copy.requestEmailDelivery", "Request email delivery"), icon: <Envelope />, disabled: busy || !emailEnabled, onClick: () => void act("delivery-requests", { channel: "email" }) }] : []),
          { label: t("b2b.negotiations.copy.printSavePDF", "Print / save PDF"), icon: <DocumentText />, onClick: () => { window.open(printHref, "_blank", "noopener,noreferrer"); } },
          ...(p.order_id ? [{ label: t("b2b.negotiations.copy.viewOrder", "View order"), icon: <ArrowUpRightOnBox />, to: `/b2b/orders/${p.order_id}` }] : []),
        ] }, ...(canUpdate && !closed ? [{ actions: [{ label: t("b2b.negotiations.copy.withdraw", "Withdraw"), icon: <XCircle />, disabled: busy, onClick: () => void act("withdraw") }] }] : [])]} />
      </div>
      {error && <Text role="alert" size="small" className="px-6 pb-4 text-ui-fg-error">{error}</Text>}
      {notice && <Text role="status" size="small" className="px-6 pb-4">{notice}</Text>}
    </Container>
  );
  const heading = kind === "sales-proposals" ? nativeHeading : legacyHeading;
  const nativePublication = (
    <Container className="p-0">
      <div className="flex items-center justify-between px-6 py-4"><Heading level="h2">{t("b2b.negotiations.copy.publication", "Publication")}</Heading>
        {canUpdate && p.status === "draft" && <ActionMenu groups={[{ actions: [{ label: t("b2b.negotiations.copy.makeAvailable", "Make available"), icon: <ArrowUpRightOnBox />, onClick: () => setPublicationOpen(true) }] }]} />}
      </div>
      <SectionRow title={t("b2b.negotiations.copy.currentRevision", "Current revision")} value={String(p.revision)} />
      <SectionRow title={t("b2b.negotiations.copy.expiry", "Expiry")} value={date(p.expires_at)} />
      <SectionRow title={t("b2b.negotiations.copy.origin", "Origin")} value={p.origin === "customer" ? t("b2b.negotiations.copy.customerRequest", "Customer request") : t("b2b.negotiations.copy.merchantProposal", "Merchant proposal")} />
      <Drawer open={publicationOpen} onOpenChange={setPublicationOpen}><Drawer.Content>
        <form className="flex h-full flex-col" onSubmit={async e => { e.preventDefault(); await act("publish", { expires_at: editedExpiry === null ? p.expires_at ?? null : editedExpiry ? new Date(editedExpiry).toISOString() : null }); }}>
          <Drawer.Header><Drawer.Title>{t("b2b.negotiations.copy.makeAvailable", "Make available")}</Drawer.Title></Drawer.Header>
          <Drawer.Body className="flex flex-col gap-y-4">
            <Text size="small">{t("b2b.negotiations.copy.publishingMakesThisRevisionAvailableDeliveryByEmailIsASeparateRequest", "Publishing makes this revision available. Delivery by email is a separate request.")}</Text>
            <Label htmlFor="proposal-expiry">{t("b2b.negotiations.copy.expiryOptional", "Expiry (optional)")}</Label>
            <Input id="proposal-expiry" type="datetime-local" value={expiryInput} onChange={e => setExpiry({ scope: expiryScope, value: e.target.value })} />
            <Text size="small" className="text-ui-fg-subtle">{t("b2b.negotiations.copy.clearTheDateToRemoveTheExpiry", "Clear the date to remove the expiry.")}</Text>
            {error && <Text role="alert" size="small" className="text-ui-fg-error">{error}</Text>}
          </Drawer.Body>
          <Drawer.Footer><Button size="small" variant="secondary" type="button" onClick={() => setPublicationOpen(false)}>{t("b2b.negotiations.copy.cancel", "Cancel")}</Button><Button size="small" type="submit" disabled={p.status !== "draft" || !canUpdate} isLoading={busy}>{t("b2b.negotiations.copy.makeAvailable", "Make available")}</Button></Drawer.Footer>
        </form>
      </Drawer.Content></Drawer>
    </Container>
  );
  const summaryAfter = canConvert ? <div className="px-6 py-4 flex items-center justify-end gap-x-2 bg-ui-bg-component"><Button variant="secondary" size="small" isLoading={busy} onClick={() => void act("convert-to-order", { draft_version: p.draft_order.version })}>{t("b2b.negotiations.copy.convertToOrder", "Convert to order")}</Button></div> : null;
  const mainAfter = (
    <>
      {typeof p.change_request === "string" &&
        p.change_request.trim().length > 0 && (
          <Card title={t("b2b.negotiations.copy.customerRequestedChanges", "Customer requested changes")}>
            <Text size="small" className="whitespace-pre-wrap">{p.change_request}</Text>
          </Card>
        )}
      {kind === "sales-proposals" ? nativePublication : <Card title={t("b2b.negotiations.copy.publication", "Publication")}>
        <Text size="small" className="mb-4">{t("b2b.negotiations.copy.publishingMakesThisRevisionAvailableDeliveryByEmailIsASeparateRequest", "Publishing makes this revision available. Delivery by email is a separate request.")}</Text>
        <dl className="mb-4 grid grid-cols-2 gap-3">
          <dt>{t("b2b.negotiations.copy.currentRevision", "Current revision")}</dt>
          <dd>{p.revision}</dd>
          <dt>{t("b2b.negotiations.copy.expiry", "Expiry")}</dt>
          <dd>{date(p.expires_at)}</dd>
          <dt>{t("b2b.negotiations.copy.origin", "Origin")}</dt>
          <dd>
            {p.origin === "customer"
              ? t("b2b.negotiations.copy.customerRequest", "Customer request")
              : t("b2b.negotiations.copy.merchantProposal", "Merchant proposal")}
          </dd>
        </dl>
        <div className="flex flex-wrap items-end gap-3">
          {canUpdate && !closed && (
            <>
              <div>
                <Label htmlFor="publication-expiry">{t("b2b.negotiations.copy.expiryOptional", "Expiry (optional)")}</Label>
                <Input
                  id="publication-expiry"
                  type="datetime-local"
                  value={expiryInput}
                  onChange={(e) =>
                    setExpiry({ scope: expiryScope, value: e.target.value })
                  }
                />
                <Text size="small" className="text-ui-fg-subtle">{t("b2b.negotiations.copy.clearTheDateToRemoveTheExpiry", "Clear the date to remove the expiry.")}</Text>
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
              >{t("b2b.negotiations.copy.makeAvailable", "Make available")}</Button>
              <Button
                size="small"
                variant="secondary"
                isLoading={busy}
                onClick={() =>
                  act(kind === "quote-requests" ? "cancel" : "withdraw")
                }
              >
                {kind === "quote-requests" ? t("b2b.negotiations.copy.cancelRequest", "Cancel request") : t("b2b.negotiations.copy.withdraw", "Withdraw")}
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
              >{t("b2b.negotiations.copy.requestEmailDelivery", "Request email delivery")}</Button>
            </>
          )}
          <Button size="small" variant="secondary" asChild>
            <Link to={`${base}/print`} target="_blank" rel="noreferrer">{t("b2b.negotiations.copy.printSavePDF", "Print / save PDF")}</Link>
          </Button>
        </div>
        {!emailEnabled && (
          <Text size="small" className="mt-4 text-ui-fg-subtle">{t("b2b.negotiations.copy.emailDeliveryIsNotConfiguredPublishedRevisionsRemainAvailableForManualSharingAndPrinting", "Email delivery is not configured. Published revisions remain available for manual sharing and printing.")}</Text>
        )}
      </Card>}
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
    </>
  );
  const sidebarAfter = (
    <>
      {kind === "sales-proposals" && <RevisionHistory history={p.history || []} />}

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
    </>
  );
  return (
    <>
      {kind === "sales-proposals" ? (
        <ProposalDocument
          key={`${p.id}-${p.revision}-${refreshVersion}`}
          negotiationId={p.id}
          draftId={p.draft_order_id}
          base={base}
          heading={heading}
          mainAfter={mainAfter}
          sidebarAfter={sidebarAfter}
          summaryAfter={summaryAfter}
        />
      ) : (
        <div className="flex flex-col gap-4">
          {heading}
          <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-3">
            <div className="flex flex-col gap-4 xl:col-span-2">
              <CommercialSnapshot snapshot={p.draft_order || {}} />
              {mainAfter}
            </div>
            <div className="flex flex-col gap-4">
              <Card title={t("b2b.negotiations.copy.company", "Company")}>
                {hasPermission("b2b_company:read") ? <Link className="text-ui-fg-interactive" to={`/b2b/companies/${encodeURIComponent(p.company_id)}`}>{p.company?.name || "—"}</Link> : <Text size="small">{p.company?.name || "—"}</Text>}
                <PermissionGuard permission="customer:read"><Text size="small" className="mt-2">{negotiationIdentity(p).contact}</Text>{negotiationIdentity(p).email && <Text size="small" className="text-ui-fg-subtle">{negotiationIdentity(p).email}</Text>}</PermissionGuard>
                <Text size="small" className="mt-2 text-ui-fg-subtle">
                  {p.order_id ? t("b2b.negotiations.copy.order", "Order") : t("b2b.negotiations.copy.draftOrder", "Draft order")}
                  {p.draft_order?.display_id
                    ? ` #${p.draft_order.display_id}`
                    : t("b2b.negotiations.copy.linkedToThisNegotiation", " linked to this negotiation")}
                </Text>
              </Card>
              {sidebarAfter}
            </div>
          </div>
        </div>
      )}
      <Outlet />
    </>
  );
}

function RevisionHistory({ history }: { history: Row[] }) {
  const { t } = useTranslation();
  const published = history.filter((entry) => entry.action === "published");
  return (
    <Card title={t("b2b.negotiations.copy.versions", "Versions")}>
      {published.length ? (
        <ul className="flex flex-col gap-3">
          {published.map((entry, index) => (
            <li key={`${entry.revision}-${index}`}>
              <Text size="small" weight="plus">
                {t("b2b.negotiations.revision", "Revision")} {entry.revision}
              </Text>
              <Text size="small" className="text-ui-fg-subtle">{date(entry.created_at)}</Text>
            </li>
          ))}
        </ul>
      ) : (
        <Text size="small">{t("b2b.negotiations.copy.noPublishedVersions", "No published versions yet.")}</Text>
      )}
    </Card>
  );
}

function DeliveryRequests({
  path,
  refreshKey,
}: {
  path: string;
  refreshKey: number;
}) {
  const { t } = useTranslation();
  const translatedLabel = (value: unknown) => t(`b2b.negotiations.values.${String(value)}`, label(value));
  const result = useResource(path, refreshKey);
  return (
    <Card title={t("b2b.negotiations.copy.deliveryRequests", "Delivery requests")}>
      {result.error ? (
        <Text role="alert">{result.error}</Text>
      ) : result.loading ? (
        <Skeleton className="h-16 w-full" />
      ) : (result.data?.delivery_requests || []).length ? (
        <ul className="flex flex-col gap-3">
          {result.data!.delivery_requests.map((row: Row) => (
            <li key={row.id}>
              <Text size="small">
                {t("b2b.negotiations.revision", "Revision")} {row.revision} · {translatedLabel(row.channel)} ·{" "}
                {translatedLabel(row.status || row.state)}
              </Text>
              <Text size="small" className="text-ui-fg-subtle">
                {date(row.created_at)}
              </Text>
              {row.last_error && <Text size="small">{row.last_error}</Text>}
            </li>
          ))}
        </ul>
      ) : (
        <Text size="small">{t("b2b.negotiations.copy.noEmailDeliveryHasBeenRequested", "No email delivery has been requested.")}</Text>
      )}
    </Card>
  );
}
function Journal({ path }: { path: string }) {
  const { t } = useTranslation();
  const translatedLabel = (value: unknown) => t(`b2b.negotiations.values.${String(value)}`, label(value));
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
    <Card title={t("b2b.negotiations.copy.followUpHistory", "Follow-up history")}>
      {result.error ? (
        <Text role="alert">{result.error}</Text>
      ) : result.loading || page === null || !result.data ? (
        <Skeleton className="h-24 w-full" />
      ) : (
        <>
          <ul className="flex flex-col gap-3">
            {(result.data?.entries || []).map((entry: Row) => (
              <li key={entry.id}>
                <Text size="small">{translatedLabel(entry.fact || entry.kind)}</Text>
                <Text size="small" className="text-ui-fg-subtle">
                  {date(entry.created_at)} · {translatedLabel(entry.actor_type)} ·
                  {t("b2b.negotiations.revision", "Revision")} {entry.revision}
                </Text>
              </li>
            ))}
          </ul>
          {!(result.data?.entries || []).length && (
            <Text size="small">{t("b2b.negotiations.copy.noActivityYet", "No activity yet.")}</Text>
          )}
          <div className="mt-4 flex gap-2">
            <Button
              size="small"
              variant="secondary"
              disabled={page === null || page === 0}
              onClick={() => setPage((page ?? 0) - 1)}
            >{t("b2b.negotiations.copy.previous", "Previous")}</Button>
            <Button
              size="small"
              variant="secondary"
              disabled={
                page === null || (page + 1) * 10 >= (result.data?.count || 0)
              }
              onClick={() => setPage((page ?? 0) + 1)}
            >{t("b2b.negotiations.copy.next", "Next")}</Button>
          </div>
        </>
      )}
    </Card>
  );
}
