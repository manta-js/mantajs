/** Commercial outbox vocabulary. Dependency-free so the saga fake and the service share it.
 * A row records a business fact; it is not a delivery promise and nothing here sends it. */

export const CART_TRANSFERRED = "b2b.cart.transferred";
export const FOLLOWUP_CHANGED = "b2b.proposition.followup_changed";
export const PROPOSITION_PUBLISHED = "b2b.proposition.published";
export const NOTE_ADDED = "b2b.proposition.note_added";

/** Names the server may record. Extend here, never from request input. */
export const COMMERCIAL_EVENT_NAMES: readonly string[] = [
  CART_TRANSFERRED,
  FOLLOWUP_CHANGED,
  NOTE_ADDED,
  PROPOSITION_PUBLISHED,
  "b2b.proposition.accepted",
];

export type CommercialEventInput = {
  name: string;
  company_id: string;
  subject_type: string;
  subject_id: string;
  dedupe_key: string;
  payload: Record<string, unknown>;
};

/** One fact per finalised transfer. No snapshot, address, price or PSP data. */
export function cartTransferredEvent(t: {
  id: string;
  company_id: string;
  proposition_id?: string | null;
  source_cart_id: string;
  actor_type: string;
  actor_id: string;
  intent: string;
}): CommercialEventInput {
  return {
    name: CART_TRANSFERRED,
    company_id: t.company_id,
    subject_type: "cart_transfer",
    subject_id: t.id,
    dedupe_key: `${CART_TRANSFERRED}:${t.id}`,
    payload: {
      transfer_id: t.id,
      company_id: t.company_id,
      proposition_id: t.proposition_id ?? null,
      source_cart_id: t.source_cart_id,
      initiator: { type: t.actor_type, id: t.actor_id },
      intent: t.intent,
      // A transfer always creates the first revision of its proposition.
      revision: 1,
    },
  };
}

/** One row per follow-up version. Input for a future reminder or notification worker:
 * older versions are superseded, so their reminders must not be sent. */
export function followupChangedEvent(f: {
  proposition_id: string;
  company_id: string;
  version: number;
  revision: number;
  intent: string | null;
  action: string | null;
  expected_actor: string | null;
  assignee_user_id: string | null;
  due_at: string | null;
  fact: string | null;
  cancel_reminders: boolean;
  reminder: { at: string; version: number; actor: string } | null;
}): CommercialEventInput {
  return {
    name: FOLLOWUP_CHANGED,
    company_id: f.company_id,
    subject_type: "proposition",
    subject_id: f.proposition_id,
    dedupe_key: `${FOLLOWUP_CHANGED}:${f.proposition_id}:${f.version}`,
    payload: { ...f },
  };
}

/** Private note fact. The note text never enters the outbox. */
export function noteAddedEvent(n: {
  id: string;
  proposition_id: string;
  company_id: string;
  author_user_id: string;
  revision: number;
}): CommercialEventInput {
  return {
    name: NOTE_ADDED,
    company_id: n.company_id,
    subject_type: "proposition",
    subject_id: n.proposition_id,
    dedupe_key: `${NOTE_ADDED}:${n.id}`,
    payload: {
      note_id: n.id,
      proposition_id: n.proposition_id,
      company_id: n.company_id,
      author_user_id: n.author_user_id,
      revision: n.revision,
    },
  };
}

/** Publication means the revision became available to its buyer, never email delivery.
 * Safe references only; notification consumers resolve recipients under their own policy. */
export function propositionPublishedEvent(p: {
  id: string;
  company_id: string;
  customer_id: string | null;
  draft_order_id: string;
  revision: number;
  origin: string;
}): CommercialEventInput {
  return {
    name: PROPOSITION_PUBLISHED,
    company_id: p.company_id,
    subject_type: "proposition",
    subject_id: p.id,
    dedupe_key: `${PROPOSITION_PUBLISHED}:${p.id}:${p.revision}`,
    payload: {
      proposition_id: p.id,
      company_id: p.company_id,
      customer_id: p.customer_id,
      draft_order_id: p.draft_order_id,
      revision: p.revision,
      origin: p.origin,
    },
  };
}
