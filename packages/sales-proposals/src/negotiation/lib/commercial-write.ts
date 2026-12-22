import { MedusaError } from "@medusajs/framework/utils";

/** Columns that carry the offer, its decision or its confirmation. Writing any of them, or a
 * message, needs the revision (and status) the caller checked, re-checked under the lock. */
const COMMERCIAL_COLUMNS = [
  "status",
  "revision",
  "published_snapshot",
  "change_request",
  "expires_at",
  "order_id",
  "payment_code",
  "confirmed_by",
  "confirmed_at",
  "history",
];

/** Target status -> statuses it may be written from. Same table as assertTransition, keyed by
 * what is written rather than by the route. Nothing leaves confirmed or withdrawn. */
const SOURCES: Record<string, string[]> = {
  draft: [
    "draft",
    "requested",
    "published",
    "changes_requested",
    "customer_rejected",
    "merchant_rejected",
  ],
  published: ["draft"],
  cancelled: ["draft", "requested", "published", "changes_requested"],
  withdrawn: ["draft", "requested", "published", "changes_requested"],
  customer_rejected: ["requested", "published", "changes_requested"],
  merchant_rejected: ["requested", "published", "changes_requested"],
  changes_requested: ["published"],
  confirmed: ["published"],
};

export type CommercialExpectation = { revision: number; status?: string };

function refuse(code: string, message: string): never {
  throw new MedusaError(MedusaError.Types.CONFLICT, message, code);
}

/** Run under the proposition lock, on the fresh row, before anything is written. */
export function assertCommercialWrite(
  row: any,
  update: Record<string, unknown>,
  expect: CommercialExpectation | undefined,
  hasMessage: boolean,
) {
  const commercial = Object.keys(update).some((k) =>
    COMMERCIAL_COLUMNS.includes(k),
  );
  if (!commercial && !hasMessage) return;
  if (
    !expect ||
    expect.revision !== row.revision ||
    (expect.status !== undefined && expect.status !== row.status)
  )
    refuse(
      "commercial_revision_conflict",
      "This proposition changed since it was checked; reload before continuing",
    );
  if (!commercial) return;
  const target = update.status as string | undefined;
  if (!target || !SOURCES[target]?.includes(row.status))
    refuse(
      "commercial_transition_refused",
      `Cannot write ${target ?? "this change"} on a ${row.status} proposition`,
    );
  if ("revision" in update && update.revision !== row.revision + 1)
    refuse(
      "commercial_revision_conflict",
      "A new revision must follow the current one",
    );
}

const lastConfirmed = (history: unknown) =>
  (Array.isArray(history) ? history : [])
    .filter((h: any) => h?.action === "confirmed")
    .at(-1);

/** A confirmation written again by the attempt that committed it changes nothing. Any other
 * confirmation of a confirmed row is a conflict, whatever its payment or buyer. */
export function confirmedReplay(
  row: any,
  update: Record<string, unknown>,
  expect: CommercialExpectation | undefined,
): boolean {
  if (update.status !== "confirmed" || row.status !== "confirmed") return false;
  const committed = lastConfirmed(row.history);
  if (
    expect?.revision === row.revision &&
    update.order_id === row.order_id &&
    update.confirmed_by === row.confirmed_by &&
    update.payment_code === row.payment_code &&
    committed?.attempt &&
    lastConfirmed(update.history)?.attempt === committed.attempt
  )
    return true;
  refuse("confirmation_conflict", "This proposition is already confirmed");
}

/** The durable commit of a confirmation for this order: which attempt wrote it and which
 * payment sessions and requests it engaged. null sessions: an older commit that did not
 * record them, so every payment of the order counts as engaged. */
export function confirmationCommit(row: any, orderId: string) {
  if (!row || row.status !== "confirmed" || row.order_id !== orderId)
    return null;
  const entry: any = lastConfirmed(row.history);
  return {
    attempt: (entry?.attempt as string | undefined) ?? null,
    sessions: Array.isArray(entry?.sessions)
      ? (entry.sessions as string[])
      : null,
    requests: Array.isArray(entry?.requests)
      ? (entry.requests as string[])
      : null,
  };
}

/** Only a creation nobody worked on may be removed: not confirmed, not linked to an order,
 * first revision, no follow-up change, no note, no message from anyone but its creator. */
export function discardable(
  row: any,
  rows: {
    notes: number;
    entries: number;
    events: number;
    messages: { author_id: string }[];
  },
) {
  const creator = Array.isArray(row.history)
    ? row.history[0]?.actor_id
    : undefined;
  return (
    ["draft", "requested"].includes(row.status) &&
    !row.order_id &&
    row.revision === 1 &&
    (row.follow_up_version ?? 1) <= 1 &&
    rows.notes === 0 &&
    rows.entries <= 1 &&
    rows.events <= 1 &&
    rows.messages.length <= 1 &&
    rows.messages.every((m) => m.author_id === creator)
  );
}
