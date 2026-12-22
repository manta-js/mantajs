import { createHash } from "node:crypto";
import { MedusaError } from "@medusajs/framework/utils";
import { rfqItems } from "./quote-policy";

/** Holder of the Core purchase hold; holder_ref is the transfer ID. */
export const HOLDER_MODULE = "b2b_proposition_management";

export type TransferIntent = "quote" | "assistance" | "prepared_order";
export type TransferActor = { type: "customer" | "user"; id: string };
export type TransferState =
  | "started"
  | "holding"
  | "drafting"
  | "drafted"
  | "committed"
  | "failed"
  | "needs_recovery"
  | "conflict_detected";

/** States the saga can still move forward. The others are terminal for it. */
export const ACTIVE_STATES: TransferState[] = [
  "started",
  "holding",
  "drafting",
  "drafted",
];

export function blockerError(code: string, message?: string): never {
  throw new MedusaError(
    MedusaError.Types.CONFLICT,
    message ?? blockerMessages[code] ?? "This cart cannot be transferred",
    code,
  );
}
const blockerMessages: Record<string, string> = {
  cart_completed: "This cart already produced an order",
  cart_held: "This cart is held for another purchase path",
  cart_already_transferred: "This cart was already transferred",
  cart_transfer_active: "This cart already has a transfer",
  cart_legacy_request_active: "A quote request is already open for this cart",
  cart_payment_engaged:
    "A payment is engaged on this cart; cancel it before transferring",
  cart_shipping_unsupported:
    "This cart has several shipping methods; transfer one shipping profile at a time",
  cart_empty: "A transfer requires 1 to 200 items",
  cart_fingerprint_mismatch: "This cart changed; reload it before transferring",
  cart_shipping_address_unrecognized:
    "The delivery address of this cart is not a Company shipping address; select one before transferring",
  cart_billing_address_unrecognized:
    "The billing address of this cart is not a Company billing address; select one before transferring",
  transfer_addressee_not_allowed:
    "A Buyer can only address a transfer to themself",
};

const canonical = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object")
    return `{${Object.keys(value as object)
      .sort()
      .filter((key) => (value as any)[key] !== undefined)
      .map((key) => `${JSON.stringify(key)}:${canonical((value as any)[key])}`)
      .join(",")}}`;
  return JSON.stringify(value ?? null);
};
const sha256 = (value: unknown) =>
  createHash("sha256").update(canonical(value)).digest("hex");

// Totals may be serialised as numbers, strings or BigNumber-like objects.
function amount(value: any): number {
  if (value === null || value === undefined) return 0;
  if (typeof value === "number") return value;
  if (typeof value === "string") return Number(value);
  if (typeof value === "object" && "numeric" in value)
    return Number(value.numeric);
  if (typeof value === "object" && "value" in value) return Number(value.value);
  return Number.NaN;
}

const promoCodes = (cart: any): string[] =>
  [
    ...new Set<string>(
      (cart.promotions ?? [])
        .map((p: any) => p?.code)
        .filter((code: unknown): code is string => typeof code === "string"),
    ),
  ].sort();

/** Fields that identify a delivery or billing place. The phone is a transaction
 * contact: it is copied, fingerprinted, but never used to recognise an address. */
export const ADDRESS_FIELDS = [
  "first_name",
  "last_name",
  "company",
  "address_1",
  "address_2",
  "city",
  "province",
  "postal_code",
  "country_code",
] as const;

// Empty, null and missing are the same value; country codes are case-insensitive.
function addressValue(key: string, value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  if (!text) return null;
  return key === "country_code" ? text.toLowerCase() : text;
}

/** Every copied address field, phone included, normalised. Null for no address. */
export function addressFields(
  address: any,
): Record<string, string | null> | null {
  if (!address) return null;
  return Object.fromEntries(
    [...ADDRESS_FIELDS, "phone"].map((key) => [
      key,
      addressValue(key, address[key]),
    ]),
  );
}

/** Structural equality on every ADDRESS_FIELDS entry; the phone is ignored. */
export function sameAddress(left: any, right: any): boolean {
  if (!left || !right) return false;
  return ADDRESS_FIELDS.every(
    (key) => addressValue(key, left[key]) === addressValue(key, right[key]),
  );
}

export type CompanyAddressRow = { id: string; kind: string } & Record<
  string,
  any
>;

/** The Company address of this kind that the Cart address reproduces, or null. Several
 * identical rows resolve to the smallest ID, so the choice is stable. */
export function recognisedAddress(
  cartAddress: any,
  addresses: CompanyAddressRow[],
  kind: "shipping" | "billing",
): CompanyAddressRow | null {
  return (
    addresses
      .filter((a) => a.kind === kind && sameAddress(a, cartAddress))
      .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))[0] ?? null
  );
}

const byKey = (key: string) => (a: any, b: any) =>
  a[key] < b[key] ? -1 : a[key] > b[key] ? 1 : 0;

/** What the actor saw. A transfer only proceeds when the server Cart still matches it.
 * Covers every business field the transfer copies or relies on; timestamps, metadata,
 * payment rows and other technical fields are left out. */
export function cartFingerprint(cart: any): string {
  return sha256({
    id: cart.id,
    currency_code: cart.currency_code,
    region_id: cart.region_id,
    sales_channel_id: cart.sales_channel_id,
    customer_id: cart.customer_id ?? null,
    email: addressValue("email", cart.email),
    items: [...(cart.items ?? [])]
      .map((item: any) => ({
        id: item.id,
        variant_id: item.variant_id ?? null,
        quantity: Number(item.quantity),
        unit_price: amount(item.unit_price),
      }))
      .sort(byKey("id")),
    shipping_methods: [...(cart.shipping_methods ?? [])]
      .map((m: any) => ({
        shipping_option_id: m.shipping_option_id ?? null,
        amount: amount(m.amount),
      }))
      .sort(byKey("shipping_option_id")),
    promo_codes: promoCodes(cart),
    shipping_address: addressFields(cart.shipping_address),
    billing_address: addressFields(cart.billing_address),
    total: amount(cart.total),
    shipping_total: amount(cart.shipping_total),
    discount_total: amount(cart.discount_total),
  });
}

export function requestHash(input: {
  company_id: string;
  actor: TransferActor;
  cart_id: string;
  intent: TransferIntent;
  expected_fingerprint: string;
  /** Addressee requested by a merchant; absent means the Cart owner. */
  customer_id?: string | null;
  message?: string | null;
  justification?: string | null;
}): string {
  return sha256({
    company_id: input.company_id,
    actor_type: input.actor.type,
    actor_id: input.actor.id,
    cart_id: input.cart_id,
    intent: input.intent,
    expected_fingerprint: input.expected_fingerprint,
    customer_id: input.customer_id ?? null,
    message: input.message ?? null,
    justification: input.justification ?? null,
  });
}

/** Fail-closed: any session that is not canceled, or any amount authorised or captured,
 * means a PSP may still act on this Cart. Pending sessions are refused, not neutralised. */
export function paymentBlocker(cart: any): string | null {
  const collection = cart.payment_collection;
  if (!collection) return null;
  if (
    (collection.payment_sessions ?? []).some(
      (session: any) => session?.status !== "canceled",
    )
  )
    return "cart_payment_engaged";
  if (
    collection.status &&
    !["not_paid", "canceled"].includes(collection.status)
  )
    return "cart_payment_engaged";
  for (const key of [
    "authorized_amount",
    "captured_amount",
    "refunded_amount",
  ]) {
    const value = amount(collection[key]);
    if (!Number.isFinite(value) || value > 0) return "cart_payment_engaged";
  }
  return null;
}

export type TransferBlockerInput = {
  cart: any;
  hasOrder: boolean;
  purchaseState: { state: "open" | "held" | "transferred" };
  legacyActive: boolean;
  liveTransfer: boolean;
  /** Company address book; Cart addresses must reproduce one entry of each kind. */
  addresses: CompanyAddressRow[];
};

/** Ordered list of stable codes; empty means eligible. */
export function transferBlockers(input: TransferBlockerInput): string[] {
  const { cart } = input;
  const blockers: string[] = [];
  if (input.hasOrder || cart.completed_at) blockers.push("cart_completed");
  if (input.purchaseState.state === "held") blockers.push("cart_held");
  if (input.purchaseState.state === "transferred")
    blockers.push("cart_already_transferred");
  if (input.liveTransfer) blockers.push("cart_transfer_active");
  if (input.legacyActive) blockers.push("cart_legacy_request_active");
  const payment = paymentBlocker(cart);
  if (payment) blockers.push(payment);
  if ((cart.shipping_methods?.length ?? 0) > 1)
    blockers.push("cart_shipping_unsupported");
  const items = cart.items ?? [];
  if (
    !items.length ||
    items.length > 200 ||
    items.some(
      (item: any) =>
        !item.variant_id ||
        !Number.isInteger(Number(item.quantity)) ||
        Number(item.quantity) < 1 ||
        Number(item.quantity) > 100000,
    )
  )
    blockers.push("cart_empty");
  // No destination is valid. Never replace a missing destination with a default.
  if ((cart.shipping_address != null || cart.shipping_methods?.length) && !recognisedAddress(cart.shipping_address, input.addresses, "shipping"))
    blockers.push("cart_shipping_address_unrecognized");
  if (!recognisedAddress(cart.billing_address, input.addresses, "billing"))
    blockers.push("cart_billing_address_unrecognized");
  return blockers;
}

/** Native draft ID derived from the claim only, never from client input. The format
 * matches Medusa IDs (`order_` + 26 uppercase chars). */
export function deterministicDraftId(transferId: string): string {
  return `order_${createHash("sha256")
    .update(`b2b-cart-transfer:${transferId}`)
    .digest("hex")
    .slice(0, 26)
    .toUpperCase()}`;
}

/** Address copied to the draft: the Cart values, which reproduce the Company entry, and
 * the Cart phone, or the Company phone when the Cart has none. Null fields are dropped. */
function copiedAddress(cartAddress: any, companyAddress: any) {
  const fields: Record<string, string | null> =
    addressFields(cartAddress) ?? {};
  if (!fields.phone) fields.phone = addressValue("phone", companyAddress.phone);
  return Object.fromEntries(
    Object.entries(fields).filter(([, value]) => value !== null),
  ) as Record<string, string>;
}

/** Customer-facing evidence only. Never copy a transfer payload, contact,
 * private metadata or payment data into the history. Legacy transfers contain
 * only the variant and quantity. Never infer their prices from today's catalog. */
export function historySnapshot(source: any): Record<string, any> | undefined {
  if (!Array.isArray(source?.items)) return undefined;
  const fields = (row: any, names: string[]) =>
    Object.fromEntries(names.flatMap((name) =>
      typeof row?.[name] === "string" ? [[name, row[name]]] : [],
    ));
  const amounts = (row: any, names: string[]) =>
    Object.fromEntries(names.flatMap((name) => {
      if (row?.[name] == null) return [];
      const value = amount(row[name]);
      return Number.isFinite(value) ? [[name, value]] : [];
    }));
  const totals = ["subtotal", "total", "tax_total", "discount_total"];
  return {
    ...fields(source, ["currency_code"]),
    ...amounts(source, [...totals, "item_subtotal", "shipping_total", "credit_line_total"]),
    items: source.items.map((line: any) => ({
      ...fields(line, ["id", "variant_id", "title", "subtitle", "variant_title", "variant_sku", "thumbnail"]),
      ...amounts(line, [...totals, "quantity", "unit_price"]),
    })),
  };
}

/** The original basket is for display only. Draft creation receives only
 * variant IDs and quantities, so native pricing recalculates every line. */
export function transferSnapshot(
  cart: any,
  addresses: CompanyAddressRow[],
  parties: { addressee_customer_id: string },
) {
  const shipping = recognisedAddress(
    cart.shipping_address,
    addresses,
    "shipping",
  );
  if (!shipping && (cart.shipping_address != null || cart.shipping_methods?.length)) blockerError("cart_shipping_address_unrecognized");
  const billing = recognisedAddress(cart.billing_address, addresses, "billing");
  if (!billing) blockerError("cart_billing_address_unrecognized");
  const shipping_address = shipping ? copiedAddress(cart.shipping_address, shipping) : null;
  return {
    region_id: cart.region_id,
    sales_channel_id: cart.sales_channel_id,
    currency_code: cart.currency_code,
    // The Cart creator stays on the source Cart; the addressee receives the draft.
    cart_customer_id: cart.customer_id ?? null,
    addressee_customer_id: parties.addressee_customer_id,
    email: addressValue("email", cart.email),
    shipping_phone: shipping_address?.phone ?? null,
    shipping_address_id: shipping?.id ?? null,
    billing_address_id: billing.id,
    shipping_address,
    billing_address: copiedAddress(cart.billing_address, billing),
    items: rfqItems(cart),
    original_cart: historySnapshot(cart),
    shipping_option_id: cart.shipping_methods?.[0]?.shipping_option_id ?? null,
    promo_codes: promoCodes(cart),
  };
}

/** The Company entries the snapshot points to must still describe the copied places.
 * An address edited or removed since the claim refuses the draft before any native write. */
export function assertSnapshotAddresses(
  snapshot: Record<string, any>,
  addresses: CompanyAddressRow[],
) {
  const still = (kind: "shipping" | "billing") => {
    const entry = addresses.find(
      (a) => a.id === snapshot[`${kind}_address_id`] && a.kind === kind,
    );
    return !!entry && sameAddress(entry, snapshot[`${kind}_address`]);
  };
  if (!(snapshot.shipping_address_id === null && snapshot.shipping_address === null && !snapshot.shipping_option_id) && !still("shipping")) blockerError("cart_shipping_address_unrecognized");
  if (!still("billing")) blockerError("cart_billing_address_unrecognized");
}

export type StoreTransferStatus =
  "processing" | "completed" | "failed" | "needs_attention";

export function storeTransferStatus(t: {
  state: string;
  hold_committed_at?: unknown;
}): StoreTransferStatus {
  if (t.state === "committed")
    return t.hold_committed_at ? "completed" : "processing";
  if (t.state === "failed") return "failed";
  if (t.state === "needs_recovery" || t.state === "conflict_detected")
    return "needs_attention";
  return "processing";
}

/** Store view of a transfer: no snapshot, version, error, justification or draft ID. */
export function toStoreTransfer(t: any) {
  return {
    id: t.id,
    status: storeTransferStatus(t),
    intent: t.intent,
    source_cart_id: t.source_cart_id,
    proposition_id:
      storeTransferStatus(t) === "completed"
        ? (t.proposition_id ?? null)
        : null,
    created_at: t.created_at,
  };
}

/** A transferred proposition is only publishable or confirmable once the Cart hold is
 * committed. Rows without a transfer (direct or legacy copies) pass. */
export function assertTransferComplete(
  proposition: { transfer_id?: string | null },
  transfer: { state: string; hold_committed_at?: unknown } | null | undefined,
) {
  if (!proposition.transfer_id) return;
  if (
    !transfer ||
    transfer.state !== "committed" ||
    !transfer.hold_committed_at
  )
    blockerError(
      "transfer_incomplete",
      "The cart transfer of this proposition is not complete",
    );
}

const storePropositionFields = [
  "id",
  "company_id",
  "customer_id",
  "draft_order_id",
  "status",
  "revision",
  "change_request",
  "order_id",
  "payment_code",
  "confirmed_by",
  "confirmed_at",
  "origin",
  "source_cart_id",
  "expires_at",
  "created_at",
  "updated_at",
  "intent",
  "entry_mode",
];

/** Explicit Store allowlist of persisted proposition fields. Computed fields are added
 * by the caller; transfer_id, raw history and internal snapshots never leave. */
export function storePropositionBase(p: Record<string, any>) {
  const view = Object.fromEntries(
    storePropositionFields
      .filter((key) => p[key] !== undefined)
      .map((key) => [key, p[key]]),
  );
  if (p.origin === "merchant") {
    const shared = p.history?.find((entry: any) => entry.action === "published");
    if (shared?.created_at) view.created_at = shared.created_at;
    else delete view.created_at;
  }
  return view;
}

/** Only events already communicated to the buyer belong on the storefront. */
const visibleActions = new Set([
  "transferred", "published", "changes_requested", "accepted", "confirmed",
  "withdrawn", "cancelled", "customer_rejected", "merchant_rejected",
]);
export function storeHistory(history: any[] | null | undefined, origin?: string) {
  return (history ?? [])
    .filter(entry => visibleActions.has(entry.action) &&
      !(origin === "merchant" && entry.action === "transferred"))
    .map(entry => ({
      action: entry.action,
      revision: entry.revision,
      message: entry.message,
      created_at: entry.created_at,
      snapshot: ["transferred", "published"].includes(entry.action)
        ? historySnapshot(entry.snapshot) : undefined,
    }));
}
