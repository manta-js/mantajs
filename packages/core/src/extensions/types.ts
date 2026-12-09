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

export type B2BPurchaseOperation =
  | "cart.complete"
  | "order.create"
  | "draft.create";

export type B2BPurchaseItem = {
  readonly variant_id: string | null;
  readonly quantity: number;
  readonly unit_price: number | null;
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
  readonly items: readonly B2BPurchaseItem[];
  /** Cart total when Medusa computed it (checkout); null for backend creation. */
  readonly total: number | null;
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
  /** Request/workflow scope. Resolve read services only; do not write here. */
  readonly container: MedusaContainer;
};

export type B2BExtension = {
  /** Unique, stable id: /^[a-z0-9][a-z0-9_.-]*$/. Also used in refusal messages. */
  readonly id: string;
  /** Ascending execution order; ties are broken by id. Default 0. */
  readonly order?: number;
  /** Commercial attribute keys this extension owns. Required to return attributes. */
  readonly commercial_keys?: readonly string[];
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
  extensions?: readonly B2BExtension[];
};
