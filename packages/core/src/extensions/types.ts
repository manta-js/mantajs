import type { MedusaContainer } from "@medusajs/framework/types";

/** Scalar attribute value an extension may contribute to price/promotion rules. */
export type B2BCommercialScalar = string | number | boolean | null;
export type B2BCommercialValue =
  | B2BCommercialScalar
  | readonly B2BCommercialScalar[];
export type B2BCommercialAttributes = Record<string, B2BCommercialValue>;

export type B2BActorType = "customer" | "user" | "system";
/** `unknown: true` marks a system caller that did not identify itself. */
export type B2BActor = {
  readonly type: B2BActorType;
  readonly id: string | null;
  readonly unknown?: true;
};
export type B2BOrigin = "store" | "admin" | "import" | "system" | "legacy";

/** Optional Company permissions are evaluated on a verified active membership.
 * A policy may refuse; it never creates membership or grants native Admin rights. */
export type B2BCompanyActionInput = {
  readonly schema_version: 1;
  readonly company_id: string;
  readonly buyer_id: string;
  readonly cart_id?: string;
  readonly customer_id: string;
  readonly action: "cart.prepare" | "order.place" | "members.invite" | "members.manage";
  readonly origin: "store";
};

export type B2BPurchaseOperation =
  | "cart.complete"
  | "order.create"
  | "draft.create"
  /** Company Cart add/update, before any write; `items` is the resulting cart. */
  | "cart.items.update";

export type B2BPurchaseItem = {
  readonly variant_id: string | null;
  readonly quantity: number;
  readonly unit_price: number | null;
};

/** Line requested by one `cart.items.update` mutation (new quantity for an update). */
export type B2BProposedItem = {
  readonly variant_id: string;
  readonly quantity: number;
};

/** Frozen snapshot given to purchase validators after every Core precondition passed. */
export type B2BPurchaseInput = {
  readonly schema_version: 1;
  readonly operation: B2BPurchaseOperation;
  readonly commerce_type: "b2b" | "b2c";
  readonly company_id: string | null;
  readonly customer_id: string | null;
  readonly actor: B2BActor;
  readonly origin: B2BOrigin;
  readonly cart_id: string | null;
  readonly currency_code: string | null;
  readonly region_id: string | null;
  readonly sales_channel_id: string | null;
  readonly email: string | null;
  /** For `cart.items.update`: the complete resulting cart, one entry per variant. */
  readonly items: readonly B2BPurchaseItem[];
  /** Only for `cart.items.update`: the lines requested by this mutation. */
  readonly proposed_items?: readonly B2BProposedItem[];
  /** Cart total when Medusa computed it (checkout); null for backend creation
   * and for `cart.items.update` (validated before any write). */
  readonly total: number | null;
};

/** Native Cart credit line, as seen at checkout. */
export type B2BCheckoutCreditLine = {
  readonly id: string;
  readonly reference: string | null;
  readonly reference_id: string | null;
  readonly amount: number;
};

/** Given to `prepareCheckout`, after every Core checkout validation passed. */
export type B2BCheckoutPrepareInput = B2BPurchaseInput & {
  readonly operation: "cart.complete";
  readonly credit_lines: readonly B2BCheckoutCreditLine[];
  /** Optional server-verified native Cart collection and active Region provider.
   * A selector is input to preparation, never evidence of Buyer authorization. */
  readonly payment_selection?: Readonly<{provider_id:string;payment_collection_id:string}>;
  /** Stable per cart placement: `manta-checkout:<cart_id>:<placement|native>`.
   * Shared by every extension; scope it with your extension id. */
  readonly idempotency_key: string;
};

/** JSON-serializable value an extension needs to complete or release its hold. */
export type B2BCheckoutReceipt =
  | string
  | number
  | boolean
  | null
  | readonly B2BCheckoutReceipt[]
  | { readonly [key: string]: B2BCheckoutReceipt };
/** Receipts by extension id. */
export type B2BCheckoutReceipts = Readonly<Record<string, B2BCheckoutReceipt>>;

export type B2BCheckoutCompleteInput = {
  readonly receipt: B2BCheckoutReceipt;
  readonly order_id: string;
  readonly idempotency_key: string;
};
export type B2BCheckoutCompensateInput = {
  readonly receipt: B2BCheckoutReceipt;
  readonly idempotency_key: string;
};

/** Optional feature descriptor owned and persisted by its extension. */
export type B2BExtensionFeature = {
  /** /^[a-z][a-z0-9_-]{0,63}$/, unique. */
  readonly key: string;
  readonly label: string;
  /** Reads the extension's own persisted setting. Absent: enabled when installed. */
  readonly isEnabled?: (context: B2BExtensionContext) => boolean | Promise<boolean>;
  /** Called by the extension’s own authenticated Admin settings. Absent: not toggleable. */
  readonly setEnabled?: (
    enabled: boolean,
    context: B2BExtensionContext,
  ) => void | Promise<void>;
};

/** Frozen snapshot given to registration validators before the Company exists. */
export type B2BRegistrationInput = {
  readonly schema_version: 1;
  readonly operation: "company.register";
  readonly customer_id: string;
  readonly actor: B2BActor;
  readonly origin: "store";
  readonly company: {
    readonly name: string;
    readonly currency_code: string;
    readonly billing_address: Readonly<Record<string, unknown>>;
  };
};

/** Frozen snapshot given to Buyer activation validators, after Core loaded the
 * existing Company and native Customer and before the membership is written.
 * `already_active` is true for an idempotent replay (no state change follows). */
export type B2BBuyerGrantInput = {
  readonly schema_version: 1;
  readonly operation: "buyer.grant";
  readonly actor: B2BActor;
  readonly origin: B2BOrigin;
  readonly already_active: boolean;
  readonly company: {
    readonly id: string;
    readonly name: string | null;
    readonly status: string | null;
    readonly currency_code: string | null;
  };
  readonly customer: {
    readonly id: string;
    readonly email: string | null;
    readonly has_account: boolean;
  };
};

/** Same input for the price path and the promotion path; only `target` differs. */
export type B2BCommercialInput = {
  readonly schema_version: 1;
  readonly target: "pricing" | "promotion";
  readonly commerce_type: "b2b" | "b2c";
  readonly company_id: string | null;
  readonly company_group_ids: readonly string[];
  readonly customer_id: string | null;
};

export type B2BExtensionContext = {
  /** Request/workflow scope. Resolve read services only; only the checkout
   * lifecycle hooks and `feature.setEnabled` may write their own data. */
  readonly container: MedusaContainer;
};

export type B2BExtension = {
  /** Unique, stable id: /^[a-z0-9][a-z0-9_.-]*$/. Also used in refusal messages. */
  readonly id: string;
  /** Store routes owned by this extension that support Company commerce in
   * B2B-only mode. This bypasses only the mode gate, never route authorization. */
  readonly storeRoutes?: readonly {
    readonly path: string;
    readonly methods: readonly string[];
    readonly prefix?: boolean;
  }[];
  /** Ascending execution order; ties are broken by id. Default 0. */
  readonly order?: number;
  /** Commercial attribute keys this extension owns. Required to return attributes. */
  readonly commercial_keys?: readonly string[];
  /** Marks an approval policy with typed Draft lifecycle callbacks. */
  readonly placementApproval?: true;
  /** Optional Cart policy: every installed callback must explicitly authorize.
   * Providers revalidate during prepareCheckout under their quota locks. */
  readonly authorizeEmployeePlacement?: (
    input: B2BPurchaseInput,
    context: B2BExtensionContext,
  ) => boolean | Promise<boolean>;
  /** Called by Core only after native Customer identity and active Buyer checks.
   * No policy return value can grant or expand the underlying membership. */
  readonly authorizeCompanyAction?: (
    input: B2BCompanyActionInput,
    context: B2BExtensionContext,
  ) => void | Promise<void>;
  /** Throw to refuse. The return value is ignored: an extension cannot grant. */
  readonly validatePurchase?: (
    input: B2BPurchaseInput,
    context: B2BExtensionContext,
  ) => void | Promise<void>;
  /** Throw to refuse a self-service Company registration. */
  readonly validateRegistration?: (
    input: B2BRegistrationInput,
    context: B2BExtensionContext,
  ) => void | Promise<void>;
  /** Throw to refuse activating a Buyer through `grantCompanyBuyerWorkflow`
   * (the Admin buyers route and validation before Store invitation acceptance).
   * Not called by self-registration (see
   * `validateRegistration`) nor by direct privileged service/CRUD writes. */
  readonly validateBuyerGrant?: (
    input: B2BBuyerGrantInput,
    context: B2BExtensionContext,
  ) => void | Promise<void>;
  /** Settings > B2B features status row. */
  readonly feature?: B2BExtensionFeature;
  /** Checkout hold, called by Core after rights and every checkout validation,
   * under the native cart lock, just before native order writes. Called again with
   * the same `idempotency_key` once the order exists: return the active (held or
   * committed) receipt for that key, never hold twice. Once that receipt was
   * compensated, a later retry with the same key must create a new hold and
   * return a new receipt (e.g. with a generation). Throw to refuse. */
  readonly prepareCheckout?: (
    input: B2BCheckoutPrepareInput,
    context: B2BExtensionContext,
  ) => B2BCheckoutReceipt | void | Promise<B2BCheckoutReceipt | void>;
  /** Commits the hold once the order is created and attributed. Idempotent. */
  readonly completeCheckout?: (
    input: B2BCheckoutCompleteInput,
    context: B2BExtensionContext,
  ) => void | Promise<void>;
  /** Releases exactly this receipt (held or committed), never a newer receipt
   * of the same key. Idempotent: Core may call it twice for one receipt. */
  readonly compensateCheckout?: (
    input: B2BCheckoutCompensateInput,
    context: B2BExtensionContext,
  ) => void | Promise<void>;
  /** Return only declared keys with scalar (or scalar array) values. */
  readonly commercialContext?: (
    input: B2BCommercialInput,
    context: B2BExtensionContext,
  ) =>
    | B2BCommercialAttributes
    | undefined
    | void
    | Promise<B2BCommercialAttributes | undefined | void>;
};

/** Plugin/module options accepted by `@mantajs/core`. */
export type B2BCoreOptions = {
  commerce: Readonly<{ mode: "b2b_only" | "mixed" }>;
  extensions?: readonly B2BExtension[];
};
