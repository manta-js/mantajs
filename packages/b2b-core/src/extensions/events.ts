import type { B2BActor, B2BOrigin } from "./types";

/** Versioned business events. Emitted after the transaction opened by the Core
 * business method commits (see recordBusinessEvent_ for the caller-managed limit). */
export const B2BEvents = Object.freeze({
  COMPANY_CREATED: "b2b.company.created",
  COMPANY_STATUS_CHANGED: "b2b.company.status_changed",
  BUYER_GRANTED: "b2b.buyer.granted",
  BUYER_REVOKED: "b2b.buyer.revoked",
  COMPANY_GROUP_COMPANY_ADDED: "b2b.company_group.company_added",
  COMPANY_GROUP_COMPANY_REMOVED: "b2b.company_group.company_removed",
  COMPANY_ADDRESS_CREATED: "b2b.company_address.created",
  COMPANY_ADDRESS_UPDATED: "b2b.company_address.updated",
  COMPANY_ADDRESS_DELETED: "b2b.company_address.deleted",
  DRAFT_ORDER_CREATED: "b2b.draft_order.created",
  /** Pre-existing placement event; payload unchanged (see B2BOrderPlacedPayload). */
  ORDER_PLACED: "b2b.order.placed",
} as const);
export type B2BEventName = (typeof B2BEvents)[keyof typeof B2BEvents];

export const B2B_EVENT_SCHEMA_VERSION = 1 as const;

/** Explicit actor for mutations whose caller did not identify itself. */
export const B2B_UNKNOWN_SYSTEM_ACTOR: B2BActor = Object.freeze({
  type: "system",
  id: null,
  unknown: true,
});

type Envelope<R extends string, A extends string> = {
  /** Unique per committed mutation; identical on every redelivery of this message. */
  event_id: string;
  schema_version: typeof B2B_EVENT_SCHEMA_VERSION;
  occurred_at: string;
  company_id: string;
  resource: { type: R; id: string };
  actor: B2BActor;
  origin: B2BOrigin;
  action: A;
};

export type B2BCompanyCreatedPayload = Envelope<"company", "created"> & {
  to: { status: string };
};
export type B2BCompanyStatusChangedPayload = Envelope<
  "company",
  "status_changed"
> & { from: { status: string }; to: { status: string } };
export type B2BBuyerGrantedPayload = Envelope<"buyer", "granted"> & {
  customer_id: string;
  from: { active: boolean | null };
  to: { active: true };
};
export type B2BBuyerRevokedPayload = Envelope<"buyer", "revoked"> & {
  customer_id: string;
  from: { active: true };
  to: { active: false };
};
export type B2BCompanyGroupMembershipPayload = Envelope<
  "company_group_membership",
  "company_added" | "company_removed"
> & { company_group_id: string };
export type B2BCompanyAddressPayload = Envelope<
  "company_address",
  "created" | "updated" | "deleted"
> & { kind: string };
export type B2BDraftOrderCreatedPayload = Envelope<"order", "created"> & {
  order_id: string;
  customer_id: string | null;
};
/** Legacy v0 payload kept byte-compatible; event_id is `b2b.order.placed:<order_id>`. */
export type B2BOrderPlacedPayload = {
  id: string;
  order_id: string;
  company_id: string;
  customer_id: string | null;
  placed_by_actor_type: "customer" | "user" | "system" | null;
  placed_by_actor_id: string | null;
  origin: B2BOrigin;
  event_id: string;
};

export type B2BEventPayloads = {
  "b2b.company.created": B2BCompanyCreatedPayload;
  "b2b.company.status_changed": B2BCompanyStatusChangedPayload;
  "b2b.buyer.granted": B2BBuyerGrantedPayload;
  "b2b.buyer.revoked": B2BBuyerRevokedPayload;
  "b2b.company_group.company_added": B2BCompanyGroupMembershipPayload;
  "b2b.company_group.company_removed": B2BCompanyGroupMembershipPayload;
  "b2b.company_address.created": B2BCompanyAddressPayload;
  "b2b.company_address.updated": B2BCompanyAddressPayload;
  "b2b.company_address.deleted": B2BCompanyAddressPayload;
  "b2b.draft_order.created": B2BDraftOrderCreatedPayload;
  "b2b.order.placed": B2BOrderPlacedPayload;
};

/** Who performed a business mutation. Omit for an explicit unknown system actor. */
export type B2BAudit = { actor?: B2BActor; origin?: B2BOrigin };
