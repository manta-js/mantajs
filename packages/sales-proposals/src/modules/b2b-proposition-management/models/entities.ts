import { model } from "@medusajs/framework/utils";
export const Proposition = model.define("b2b_proposition", {
  id: model.id({ prefix: "bprop" }).primaryKey(),
  company_id: model.text().index(),
  customer_id: model.text().index().nullable(),
  draft_order_id: model.text().unique(),
  status: model
    .enum([
      "draft",
      "requested",
      "published",
      "changes_requested",
      "confirmed",
      "withdrawn",
      "cancelled",
      "customer_rejected",
      "merchant_rejected",
    ])
    .default("draft"),
  stage: model
    .enum(["preparation", "negotiation", "ordered", "closed"])
    .index()
    .default("preparation"),
  engaged_at: model.dateTime().nullable(),
  revision: model.number().default(1),
  published_snapshot: model.json().nullable(),
  change_request: model.text().nullable(),
  order_id: model.text().nullable(),
  payment_code: model.text().nullable(),
  confirmed_by: model.text().nullable(),
  confirmed_at: model.dateTime().nullable(),
  history: model.json<any[]>().default([]),
  origin: model.enum(["merchant", "customer"]).default("merchant"),
  source_cart_id: model.text().nullable(),
  expires_at: model.dateTime().nullable(),
  // Additive T2 fields: nullable intent for history, entry_mode backfilled by migration.
  intent: model.enum(["quote", "assistance", "prepared_order"]).nullable(),
  entry_mode: model.enum(["direct", "copy", "transfer"]).default("direct"),
  transfer_id: model.text().unique().nullable(),
  // T5 commercial follow-up. Its version is independent of the commercial revision;
  // follow_up_revision is the revision the next action refers to.
  follow_up_state: model
    .enum(["inactive", "open", "closed"])
    .default("inactive"),
  follow_up_version: model.number().default(1),
  follow_up_revision: model.number().nullable(),
  follow_up_action: model
    .enum([
      "prepare_offer",
      "review_request",
      "review_customer_changes",
      "review_customer_message",
      "await_customer_response",
      "follow_up_customer",
      "await_payment",
    ])
    .nullable(),
  follow_up_due_at: model.dateTime().nullable(),
  // Native Medusa User id, checked at the API edge.
  assignee_user_id: model.text().nullable(),
  // Computed expiry recorded once: it stops reminders without a new status.
  follow_up_expired_at: model.dateTime().nullable(),
});
/** Follow-up journal. Append-only, written in the same transaction as the change it records.
 * Admin only: never projected to Store. */
export const FollowupEntry = model.define("b2b_proposition_followup_entry", {
  id: model.id({ prefix: "bfue" }).primaryKey(),
  proposition_id: model.text().index(),
  company_id: model.text().index(),
  kind: model.enum(["change", "fact", "expiry", "message", "note"]),
  fact: model.text().nullable(),
  actor_type: model.enum(["user", "customer", "system"]),
  actor_id: model.text().nullable(),
  revision: model.number(),
  version: model.number(),
  from_state: model.json().nullable(),
  to_state: model.json().nullable(),
  message_id: model.text().nullable(),
  note_id: model.text().nullable(),
});
/** Private merchant note. Public exchanges stay QuoteMessage. Author is set by the server. */
export const InternalNote = model.define("b2b_proposition_note", {
  id: model.id({ prefix: "bpnote" }).primaryKey(),
  proposition_id: model.text().index(),
  company_id: model.text().index(),
  author_user_id: model.text(),
  revision: model.number(),
  text: model.text(),
});
/** Durable claim of one Cart -> draft transfer. Internal: never projected to Store as is. */
export const CartTransfer = model
  .define("b2b_cart_transfer", {
    id: model.id({ prefix: "bctr" }).primaryKey(),
    company_id: model.text().index(),
    source_cart_id: model.text().index(),
    actor_type: model.enum(["customer", "user"]),
    actor_id: model.text(),
    // Buyer the preparation is addressed to (the actor for customers, the Cart owner for users).
    customer_id: model.text(),
    intent: model.enum(["quote", "assistance", "prepared_order"]),
    idempotency_key: model.text(),
    request_hash: model.text(),
    cart_fingerprint: model.text(),
    snapshot: model.json(),
    message: model.text().nullable(),
    justification: model.text().nullable(),
    state: model
      .enum([
        "started",
        "holding",
        "drafting",
        "drafted",
        "committed",
        "failed",
        "needs_recovery",
        "conflict_detected",
      ])
      .default("started"),
    // Expected deterministic ID is written before the native call (intention before effect).
    draft_order_id: model.text().nullable(),
    proposition_id: model.text().nullable(),
    error_code: model.text().nullable(),
    // Fencing token: every write is a compare-and-set on this value.
    operation_version: model.number().default(0),
    hold_committed_at: model.dateTime().nullable(),
    // Durable "nothing left to do" marker: final commit + outbox, or a failed row whose hold was released.
    settled_at: model.dateTime().nullable(),
    // Worker queue position: stamped on every recovery attempt, busy ones included, so a
    // row whose lease stays held moves behind the others. Never changes version or state.
    recovery_queued_at: model.dateTime().nullable(),
  })
  .indexes([
    {
      // Recovery worker selection: unsettled rows a worker may resume (grace on updated_at).
      name: "IDX_b2b_cart_transfer_pending",
      on: ["updated_at"],
      where:
        "settled_at IS NULL AND deleted_at IS NULL AND state IN ('started','holding','drafting','drafted','committed','failed')",
    },
    {
      name: "IDX_b2b_cart_transfer_idempotency",
      on: ["company_id", "actor_type", "actor_id", "idempotency_key"],
      unique: true,
      where: "deleted_at IS NULL",
    },
    {
      // One live transfer per Cart; only `failed` (released before any draft) frees it.
      name: "IDX_b2b_cart_transfer_live_cart",
      on: ["source_cart_id"],
      unique: true,
      where: "state <> 'failed' AND deleted_at IS NULL",
    },
    {
      name: "IDX_b2b_cart_transfer_draft_order_id",
      on: ["draft_order_id"],
      where: "deleted_at IS NULL",
    },
  ]);
/** Durable commercial outbox: one row per business fact, written by server methods only.
 * Recording is not delivery; nothing here sends or emits. */
export const CommercialEvent = model
  .define("b2b_commercial_event", {
    id: model.id({ prefix: "bcev" }).primaryKey(),
    name: model.text(),
    company_id: model.text().index(),
    subject_type: model.text(),
    subject_id: model.text(),
    dedupe_key: model.text(),
    payload: model.json(),
  })
  .indexes([
    {
      name: "IDX_b2b_commercial_event_dedupe_key",
      on: ["dedupe_key"],
      unique: true,
      where: "deleted_at IS NULL",
    },
  ]);
export const QuoteSettings = model.define("b2b_quote_settings", {
  id: model.text().primaryKey(),
  merchant_initiated: model.boolean().default(true),
  customer_initiated: model.boolean().default(false),
  assistance: model.boolean().default(false),
  merchant_cart: model.boolean().default(false),
  changes: model.boolean().default(false),
});
export const QuoteMessage = model.define("b2b_quote_message", {
  id: model.id({ prefix: "qmsg" }).primaryKey(),
  quote_id: model.text().index(),
  author_id: model.text(),
  author_type: model.enum(["merchant", "customer"]),
  revision: model.number(),
  text: model.text(),
});

/** A commercial agreement is immutable evidence, never a placed native Order. */
export const PropositionAcceptance = model.define("b2b_proposition_acceptance", {
 id: model.id({ prefix: "bpaccept" }).primaryKey(), proposition_id: model.text().index(), company_id: model.text().index(), draft_order_id: model.text(), revision: model.number(),
 accepted_by_customer_id: model.text(), accepted_by_buyer_id: model.text(), accepted_at: model.dateTime(),
 snapshot: model.json(), commercial_signature: model.text(), financial_snapshot: model.json(), snapshot_hash: model.text(), idempotency_key: model.text().unique(),
}).indexes([{ name: "IDX_b2b_proposition_acceptance_revision", on: ["proposition_id", "revision"], unique: true, where: "deleted_at IS NULL" }]);
/** Durable placement authority. A Draft reference must never be stored as Cart ID. */
export const PropositionPlacementAttempt = model.define("b2b_proposition_placement_attempt", {
 id: model.id({ prefix: "bpplace" }).primaryKey(), proposition_id: model.text().index(), company_id: model.text().index(), draft_order_id: model.text().index(), revision: model.number(), acceptance_id: model.text(),
 customer_id: model.text(), buyer_id: model.text(), role: model.enum(["admin", "member"]), authority_hash: model.text(), snapshot: model.json(), snapshot_hash: model.text(), idempotency_key: model.text().unique(),
 state: model.enum(["preparing", "prepared", "provider_pending", "session_bound", "converting", "converted", "committed", "canceled", "reconciliation_required"]).default("preparing"),
 approval_provider_ids: model.json().nullable(),
 receipts: model.json().default({}), payment_sessions: model.json<any[]>().default([]), confirmation_input: model.json().nullable(), native_conversion: model.text().nullable(), order_id: model.text().nullable(), version: model.number().default(1),
}).indexes([{ name: "IDX_b2b_proposition_placement_live_draft", on: ["draft_order_id"], unique: true, where: "state <> 'canceled' AND deleted_at IS NULL" }]);
