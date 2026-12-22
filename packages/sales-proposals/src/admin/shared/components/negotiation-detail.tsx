import { draftPromotionPermissions } from "../commerce/promotion-permissions";
import { useQuery } from "@tanstack/react-query";
import { publishedVersions } from "../lib/proposal-history";
import { negotiationStatusColor } from "../lib/status-color";
import { useTranslation } from "react-i18next";
import { usePermissions, useDate } from "@medusajs/dashboard/hooks";
import { representativeName } from "@mantajs/core/admin-sales";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  StatusBadge,
  Button,
  Container,
  DatePicker,
  Drawer,
  Heading,
  Label,
  Select,
  Skeleton,
  Text,
  Textarea,
  usePrompt,
} from "@medusajs/ui";
import { ActionMenu } from "@medusajs/dashboard/components";
import {
  PencilSquare,
  ReceiptPercent,
  XCircle,
  ArrowUpRightOnBox,
  Calendar,
  DocumentText,
} from "@medusajs/icons";
import { useLocation, Outlet, useParams } from "react-router-dom";
import { api, label, loadAssignees, useResource, type Row } from "../lib/api";
import { PublishRevision } from "./publish-revision";
import { ProposalActivity } from "./proposal-activity";
import { RevisionDrawer } from "./revision-drawer";
import { changedTerms } from "../lib/changed-terms";
import { OfferDocuments } from "./offer-documents";
import { NegotiationBuyers } from "./negotiation-buyers";
import { ProposalDocument } from "./proposal-document";
import type { NegotiationKind } from "./negotiation-list";

function NativeDate({ value }: { value: unknown }) {
  const { getFullDate } = useDate();
  return (
    <>{value ? getFullDate({ date: String(value), includeTime: true }) : "—"}</>
  );
}
function localDateInput(value: Date | null) {
  return value
    ? new Date(value.getTime() - value.getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 16)
    : "";
}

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
    <Container className={rows ? "divide-y p-0" : "p-0"}>
      <div className="flex items-center justify-between px-6 py-4">
        <Heading level="h2">{title}</Heading>
        {action}
      </div>
      {rows ? children : <div className="px-6 pb-6">{children}</div>}
    </Container>
  );
}
function Composer({
  path,
  close,
  onChanged,
}: {
  path: string;
  close: () => void;
  onChanged?: () => void;
}) {
  const { t } = useTranslation();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const title = t("b2b.negotiations.copy.addPrivateNote", "Add private note");
  return (
    <Drawer
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <Drawer.Content>
        <Drawer.Header>
          <Drawer.Title>{title}</Drawer.Title>
        </Drawer.Header>
        <Drawer.Body>
          <Text size="small" className="mb-4 text-ui-fg-subtle">
            {t("b2b.negotiations.copy.onlyMerchantsCanReadTheseNotes", "Only merchants can read these notes.")}
          </Text>
          <form
            className="flex flex-col gap-3"
            onSubmit={async (e) => {
              e.preventDefault();
              if (busy || !text.trim()) return;
              setBusy(true);
              setError("");
              try {
                await api(path, "POST", {
                  text: text.trim(),
                });
                setText("");
                close();
                onChanged?.();
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <Label htmlFor="private-note">{title}</Label>
            <Textarea id="private-note"
              aria-required="true"
              maxLength={4000}
              disabled={busy}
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
                disabled={busy || !text.trim()}
              >
                {title}
              </Button>
            </div>
          </form>
        </Drawer.Body>
      </Drawer.Content>
    </Drawer>
  );
}
function Followup({
  path,
  companyId,
  onChanged,
  close,
}: {
  path: string;
  companyId: string;
  onChanged: () => void;
  close: () => void;
}) {
  const { t } = useTranslation();
  const result = useResource(path);
  const canReadStore = usePermissions().hasPermission("store:read");
  const commerce = useQuery({
    enabled: canReadStore,
    queryKey: ["b2b-commerce-settings", "detail"],
    queryFn: () => api<{ capabilities?: { sales_representative?: boolean } }>(
      "/admin/b2b/settings/commerce",
    ),
    staleTime: 90_000,
    retry: false,
  });
  const absent = commerce.data?.capabilities?.sales_representative === false;
  const sales = useResource(
    (canReadStore && commerce.isPending) || absent
      ? null
      : "/admin/b2b/sales-representative-context",
  );
  const known = absent || Boolean(sales.data) || sales.status === 404;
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
  const followup = result.data?.followup;
  if (!followup)
    return (
      <Drawer
        open
        onOpenChange={(open) => {
          if (!open) close();
        }}
      >
        <Drawer.Content>
          <Drawer.Header>
            <Drawer.Title>
              {t("b2b.negotiations.copy.editFollowUp", "Edit follow-up")}
            </Drawer.Title>
          </Drawer.Header>
          <Drawer.Body>
            {result.error ? (
              <Text role="alert">{result.error}</Text>
            ) : (
              <Skeleton className="h-20 w-full" />
            )}
          </Drawer.Body>
        </Drawer.Content>
      </Drawer>
    );
  return (
    <FollowupForm
      {...{ followup, users, sales, candidates, path, onChanged, close }}
    />
  );
}
function FollowupForm({
  followup,
  users,
  sales,
  candidates,
  path,
  onChanged,
  close,
}: {
  followup: Row;
  users: ReturnType<typeof useResource>;
  sales: ReturnType<typeof useResource>;
  candidates: Row[];
  path: string;
  onChanged: () => void;
  close: () => void;
}) {
  const { t } = useTranslation();
  const translatedLabel = (value: unknown) =>
    t(`b2b.negotiations.values.${String(value)}`, label(value));
  const [owner, setOwner] = useState(followup.assignee_user_id || "");
  const [due, setDue] = useState(
    localDateInput(followup.due_at ? new Date(followup.due_at) : null),
  );
  const [action, setAction] = useState(followup.action || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <Drawer
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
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

              close();
              onChanged();
            } catch (e) {
              setError((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <Drawer.Header>
            <Drawer.Title>
              {t("b2b.negotiations.copy.editFollowUp", "Edit follow-up")}
            </Drawer.Title>
          </Drawer.Header>
          <Drawer.Body className="flex flex-col gap-4">
            {sales.error && sales.status !== 404 && (
              <Text role="alert">{sales.error}</Text>
            )}
            {users.error && <Text role="alert">{users.error}</Text>}
            <div>
              <Label htmlFor="owner">
                {t("b2b.negotiations.copy.owner", "Owner")}
              </Label>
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
                  <Select.Item value="unassigned">
                    {t("b2b.negotiations.copy.unassigned", "Unassigned")}
                  </Select.Item>
                  {owner &&
                    !candidates.some((person: Row) => person.id === owner) && (
                      <Select.Item value={owner}>
                        {t(
                          "b2b.negotiations.copy.previousAssignee",
                          "Previous assignee",
                        )}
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
              <Label htmlFor="due">
                {t("b2b.negotiations.copy.dueDate", "Due date")}
              </Label>
              <DatePicker
                id="due"
                aria-label={t("b2b.negotiations.copy.dueDate", "Due date")}
                granularity="minute"
                value={due ? new Date(due) : null}
                onChange={(value) => setDue(localDateInput(value))}
              />
            </div>
            {followup?.allowed_actions?.length > 0 && (
              <div>
                <Label htmlFor="follow-up-action">
                  {t("b2b.negotiations.copy.nextAction", "Next action")}
                </Label>
                <Select value={action || undefined} onValueChange={setAction}>
                  <Select.Trigger id="follow-up-action">
                    <Select.Value
                      placeholder={t(
                        "b2b.negotiations.copy.selectAction",
                        "Select action",
                      )}
                    />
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
            <Button variant="secondary" type="button" onClick={() => close()}>
              {t("b2b.negotiations.copy.cancel", "Cancel")}
            </Button>
            <Button type="submit" isLoading={busy}>
              {t("b2b.negotiations.copy.save", "Save")}
            </Button>
          </Drawer.Footer>
        </form>
      </Drawer.Content>
    </Drawer>
  );
}
export function NegotiationDetail({ kind }: { kind: NegotiationKind }) {
  const { t } = useTranslation();
  const { hasPermission, hasAllPermissions } = usePermissions();
  const canUpdate = hasPermission("order:update");
  const prompt = usePrompt();
  const { negotiation_id } = useParams();
  const result = useResource(`/admin/b2b/${kind}/${negotiation_id}`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const [panel, setPanel] = useState<"note" | "followup" | null>(
    null,
  );
  const [selected, setSelected] = useState<Row | null>(null);
  const [declining, setDeclining] = useState(false);
  const settings = useResource("/admin/b2b/settings/sales-proposals");
  const [notice, setNotice] = useState("");
  const [refreshVersion, setRefreshVersion] = useState(0);
  const editingSummary = /\/(?:items|promotions)\/?$/.test(useLocation().pathname);
  const wasEditing = useRef(editingSummary);
  useEffect(() => {
    if (wasEditing.current && !editingSummary) {
      result.refresh();
      setRefreshVersion(v => v + 1);
    }
    wasEditing.current = editingSummary;
  }, [editingSummary, result.refresh]);
  if (result.error)
    return (
      <Container>
        <Text role="alert">{result.error}</Text>
        <Button onClick={result.refresh}>
          {t("b2b.negotiations.copy.retry", "Retry")}
        </Button>
      </Container>
    );
  const p = result.data?.sales_proposal;
  if (!p) return <Skeleton className="h-40 w-full" />;
  const displayStatus = p.display_status || p.status;
  const closed = [
    "converted",
    "cancelled",
    "expired",
    "confirmed",
    "withdrawn",
    "customer_rejected",
    "merchant_rejected",
  ].includes(displayStatus);
  const canEdit = canUpdate && !closed;
  const canConvert =
    p.actions?.convert_to_order === true &&
    canUpdate &&
    !closed &&
    p.status === "published" &&
    !p.revision_in_progress &&
    Number.isSafeInteger(p.draft_order?.version) &&
    p.draft_order.version > 0;
  const canPublish =
    p.stage !== "preparation" || !!p.source_cart_id ||
    settings.data?.sales_proposals?.merchant_initiated === true;
  const scoped = `/admin/b2b/sales-proposals/${encodeURIComponent(p.id)}`;
  const base = `/b2b/${kind}/${p.id}`;
  const emailEnabled =
    (result.data?.delivery?.email_enabled ?? p.delivery?.email_enabled) ===
    true;
  async function act(action: string, body?: Record<string, unknown>) {
    if (
      ["withdraw", "cancel"].includes(action) &&
      !(await prompt({
        title: t("general.areYouSure"),
        confirmText: t("actions.continue"),
        cancelText: t("actions.cancel"),
        description:
          action === "cancel"
            ? t(
                "b2b.negotiations.copy.thisPermanentlyClosesTheRequestTheNativeDraftAndItsHistoryRemainAvailable",
                "This permanently closes the request. The native draft and its history remain available.",
              )
            : t(
                "b2b.negotiations.copy.thisClosesTheCurrentOfferTheNativeDraftAndItsHistoryRemainAvailable",
                "This closes the current offer. The native draft and its history remain available.",
              ),
      }))
    )
      return;
    if (
      action === "convert-to-order" &&
      !(await prompt({
        title: t("b2b.negotiations.copy.convertToOrder", "Convert to order"),
        description: t(
          "b2b.negotiations.copy.convertToOrderHint",
          "Create an unpaid order from this published proposal. Payment is handled on the order.",
        ),
        variant: "confirmation",
      }))
    )
      return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api(
        action === "convert-to-order"
          ? `/admin/b2b/sales-proposals/${encodeURIComponent(p.id)}/convert-to-order`
          : `${scoped}/${action}`,
        "POST",
        {
          revision: p.revision,
          ...body,
        },
      );

      setDeclining(false);
      refresh();
      setNotice(
        t("b2b.negotiations.copy.negotiationUpdated", "Negotiation updated"),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  function refresh() {
    result.refresh();
    setRefreshVersion((v) => v + 1);
  }
  const last = [...(p.history ?? [])]
    .reverse()
    .find((e) => e.action === "published");
  const dirty =
    p.status === "draft" &&
    !!p.draft_order?.items?.length &&
    (!last || (!!last.snapshot && changedTerms(last.snapshot, p.draft_order)));
  const versions = publishedVersions(p.history);
  const version = dirty ? versions.size + 1 : versions.size;
  const heading = (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {version > 0 && (
        <Text size="small" weight="plus">
          {t("b2b.negotiations.version", "Version")} {version}
        </Text>
      )}
      <StatusBadge color={negotiationStatusColor(displayStatus)}>
        {t("b2b.negotiations.statuses." + displayStatus, label(displayStatus))}
      </StatusBadge>
      {dirty && last && (
        <Text size="small" className="text-ui-fg-subtle">
          {t("b2b.negotiations.lastPublished", "Last published version")}{" "}
          {versions.size}
        </Text>
      )}
      {canEdit && (
        <ActionMenu
          groups={p.status === "requested" ? [{
            actions: [{
              label: t("b2b.negotiations.decline", "Decline request"),
              icon: <XCircle />,
              disabled: busy,
              onClick: () => setDeclining(true),
            }],
          }] : [
            {
              actions: [
                ...(canConvert
                  ? [
                      {
                        label: t(
                          "b2b.negotiations.copy.convertToOrder",
                          "Convert to order",
                        ),
                        icon: <ArrowUpRightOnBox />,
                        disabled: busy,
                        onClick: () =>
                          act("convert-to-order", {
                            draft_version: p.draft_order.version,
                          }),
                      },
                    ]
                  : []),
              ],
            },
            {
              actions: [
                {
                  label: t(
                    "b2b.negotiations.cancelProposal",
                    "Cancel proposal",
                  ),
                  icon: <XCircle />,
                  disabled: busy,
                  onClick: () =>
                    act(p.origin === "customer" ? "cancel" : "withdraw"),
                },
              ],
            },
          ]}
        />
      )}
    </div>
  );
  const summaryAfter = canEdit && p.status !== "requested" && dirty && canPublish ? (
    <PublishRevision
      version={version}
      key={p.id + ":" + p.revision}
      p={p}
      path={scoped}
      onPublished={refresh}
      emailEnabled={emailEnabled}
    />
  ) : null;
  const mainAfter = (
    <>
      {canEdit && p.status === "requested" && (
        <Drawer open={declining} onOpenChange={setDeclining}>
          <Drawer.Content>
            <form
              className="flex h-full flex-col"
              onSubmit={(e) => {
                e.preventDefault();
                const message = String(
                  new FormData(e.currentTarget).get("message") || "",
                ).trim();
                if (message) void act("reject", { message });
              }}
            >
              <Drawer.Header>
                <Drawer.Title>
                  {t("b2b.negotiations.decline", "Decline request")}
                </Drawer.Title>
              </Drawer.Header>
              <Drawer.Body>
                <Label htmlFor="decline-message">
                  {t("b2b.negotiations.reason", "Reason shared with buyer")}
                </Label>
                <Textarea
                  name="message"
                  id="decline-message"
                  required
                  maxLength={4000}
                />
                {error && <Text role="alert">{error}</Text>}
              </Drawer.Body>
              <Drawer.Footer>
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setDeclining(false)}
                >
                  {t("b2b.negotiations.copy.cancel", "Cancel")}
                </Button>
                <Button type="submit" isLoading={busy}>
                  {t("b2b.negotiations.decline", "Decline request")}
                </Button>
              </Drawer.Footer>
            </form>
          </Drawer.Content>
        </Drawer>
      )}
      {error && (
        <Text role="alert" size="small" className="px-6 pb-4 text-ui-fg-error">
          {error}
        </Text>
      )}
      {notice && (
        <Text role="status" size="small" className="px-6 pb-4">
          {notice}
        </Text>
      )}

      {p.expires_at && !closed && (
        <Text size="small" className="text-ui-fg-subtle">
          {t("b2b.negotiations.copy.validUntil", "Valid until")}{" "}
          <NativeDate value={p.expires_at} />
        </Text>
      )}
      <OfferDocuments
        versions={versions}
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
        versions={versions}
        path={`${scoped}/delivery-requests`}
        refreshKey={refreshVersion}
      />
    </>
  );
  const sidebarAfter = (
    <ProposalActivity
      p={p}
      path={scoped}
      refreshVersion={refreshVersion}
      currentVersion={version}
      onRevision={setSelected}
    >
      {canUpdate && (
        <ActionMenu
          groups={[
            {
              actions: [
                {
                  label: t(
                    "b2b.negotiations.copy.addPrivateNote",
                    "Add private note",
                  ),
                  icon: <DocumentText />,
                  onClick: () => setPanel("note"),
                },
                ...(!closed
                  ? [
                      {
                        label: t(
                          "b2b.negotiations.copy.editFollowUp",
                          "Edit follow-up",
                        ),
                        icon: <Calendar />,
                        onClick: () => setPanel("followup"),
                      },
                    ]
                  : []),
              ],
            },
          ]}
        />
      )}
    </ProposalActivity>
  );
  // Preserve the published commercial terms, including deferred delivery.
  // Never substitute the live order, which can change after conversion.
  const converted = p.status === "confirmed";
  const terms =
    converted &&
    [...(p.history ?? [])]
      .reverse()
      .find((entry) => entry.action === "published" && entry.snapshot)
      ?.snapshot;
  if (converted && !terms) {
    return (
      <Container>
        <Text role="alert">
          {t(
            "b2b.negotiations.missingPublication",
            "Published revision unavailable",
          )}
        </Text>
      </Container>
    );
  }
  const archivedOrder = terms
    ? {
        ...terms,
        items: [...terms.items],
        display_id: terms.display_id ?? p.display_id,
        created_at: p.created_at,
        company: p.company,
      }
    : undefined;
  return (
    <>
      <NegotiationBuyers rows={terms ? [{ ...p, draft_order: terms }] : []}>
        <ProposalDocument
          key={`${p.id}-${p.revision}-${refreshVersion}`}
          negotiationId={p.id}
          draftId={p.draft_order_id}
          base={base}
          archivedOrder={archivedOrder}
          heading={heading}
          mainAfter={mainAfter}
          sidebarAfter={sidebarAfter}
          summaryActions={canEdit ? (
            <ActionMenu groups={[{actions: [{
              label: t("mantaDraft.editItems", "Edit items"),
              icon: <PencilSquare />,
              to: `${base}/items`,
            }]}, ...(hasAllPermissions(draftPromotionPermissions) ? [{
              actions: [{
                label: t("mantaDraft.editPromotions", "Edit promotions"),
                icon: <ReceiptPercent />,
                to: `${base}/promotions`,
              }],
            }] : [])]} />
          ) : null}
          summaryAfter={summaryAfter}
        />
      </NegotiationBuyers>
      {selected && (
        <RevisionDrawer version={versions.get(selected.revision)} entry={selected} onClose={() => setSelected(null)} />
      )}
      {panel === "followup" && canEdit && (
        <Followup
          path={scoped + "/follow-up"}
          companyId={p.company_id}
          close={() => setPanel(null)}
          onChanged={refresh}
        />
      )}
      {panel === "note" && canUpdate && (
        <Composer
          path={scoped + "/notes"}
          close={() => setPanel(null)}
          onChanged={refresh}
        />
      )}
      <Outlet context={{ draftId: p.draft_order_id }} />
    </>
  );
}
function DeliveryRequests({
  versions,
  path,
  refreshKey,
}: {
  path: string;
  refreshKey: number;
  versions: Map<number, number>;
}) {
  const { t } = useTranslation();
  const translatedLabel = (value: unknown) =>
    t(`b2b.negotiations.values.${String(value)}`, label(value));
  const result = useResource(path, refreshKey);
  if (
    !result.error &&
    !result.loading &&
    !result.data?.delivery_requests?.length
  )
    return null;
  return (
    <Card
      title={t("b2b.negotiations.copy.deliveryRequests", "Delivery requests")}
    >
      {result.error ? (
        <Text role="alert">{result.error}</Text>
      ) : result.loading ? (
        <Skeleton className="h-16 w-full" />
      ) : (result.data?.delivery_requests || []).length ? (
        <ul className="flex flex-col gap-3">
          {result.data!.delivery_requests.map((row: Row) => (
            <li key={row.id}>
              <Text size="small">
                {t("b2b.negotiations.version", "Version")} {versions.get(row.revision) ?? "—"} ·{" "}
                {translatedLabel(row.channel)} ·{" "}
                {translatedLabel(row.status || row.state)}
              </Text>
              <Text size="small" className="text-ui-fg-subtle">
                {<NativeDate value={row.created_at} />}
              </Text>
              {row.last_error && <Text size="small">{translatedLabel(row.last_error)}</Text>}
            </li>
          ))}
        </ul>
      ) : (
        <Text size="small">
          {t(
            "b2b.negotiations.copy.noEmailDeliveryHasBeenRequested",
            "No email delivery has been requested.",
          )}
        </Text>
      )}
    </Card>
  );
}
