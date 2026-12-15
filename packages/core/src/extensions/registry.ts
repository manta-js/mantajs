import { MedusaError } from "@medusajs/framework/utils";
import { isDeepStrictEqual } from "node:util";
import type {
  B2BCompanyActionInput,
  B2BCommercialAttributes,
  B2BCommercialInput,
  B2BExtension,
  B2BBuyerGrantInput,
  B2BCheckoutPrepareInput,
  B2BCheckoutReceipt,
  B2BCheckoutReceipts,
  B2BExtensionContext,
  B2BPurchaseInput,
  B2BRegistrationInput,
} from "./types";

const compensatedPreparations = new WeakSet<object>();
/** Server-only evidence: serialized errors and client flags can never satisfy it. */
export function isCompensatedCheckoutPreparation(error:unknown):boolean {
  return typeof error==="object" && error!==null && compensatedPreparations.has(error);
}
export type CheckoutPreparationOptions = Readonly<{
  /** Persist/claim exclusive failure ownership before releasing any receipts.
   * Omit for the historical registry behavior outside the financial gateway. */
  claimFailureCompensation?: (receipts:B2BCheckoutReceipts)=>Promise<boolean>;
}>;

/** Keys owned by Core or native Medusa contexts; extensions can never claim them. */
export const B2B_RESERVED_CONTEXT_KEYS: readonly string[] = Object.freeze([
  "commerce_type",
  "company_id",
  "company_group_ids",
  "company_audience",
  "customer",
  "customer_id",
  "customer_group_id",
  "groups",
  "currency_code",
  "region_id",
  "region",
  "sales_channel_id",
  "actor",
  "actor_id",
  "actor_type",
  "origin",
  "quantity",
  "email",
  "id",
  "cart",
  "order",
  "items",
  "shipping_address",
  "billing_address",
  // Object prototype names: never valid as plain attribute keys.
  "constructor",
  "prototype",
]);

const ID = /^[a-z0-9][a-z0-9_.-]{0,99}$/;
const KEY = /^[a-z][a-z0-9_]{0,63}$/;
const FEATURE = /^[a-z][a-z0-9_-]{0,63}$/;
type CheckoutHook = "prepareCheckout" | "completeCheckout" | "compensateCheckout";

/** Receipts cross workflow storage: only plain JSON survives, so refuse anything else. */
function serializableReceipt(id: string, receipt: unknown): B2BCheckoutReceipt {
  let copy: unknown;
  try {
    copy = JSON.parse(JSON.stringify(receipt));
  } catch {
    copy = undefined;
  }
  if (copy === undefined || !isDeepStrictEqual(copy, receipt))
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      `B2B extension "${id}" returned a checkout receipt that is not JSON-serializable`,
    );
  return deepFreeze(copy) as B2BCheckoutReceipt;
}

function deepFreeze<T>(value: T): T {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

/** Inputs are copied then frozen: extensions see data, never Core references. */
export function protectedCopy<T>(value: T): T {
  return deepFreeze(structuredClone(value));
}

/** null, string, boolean or a finite number (NaN/±Infinity are not serializable rule values). */
const isScalar = (value: unknown) =>
  value === null ||
  typeof value === "string" ||
  typeof value === "boolean" ||
  (typeof value === "number" && Number.isFinite(value));

function invalid(message: string): never {
  throw new MedusaError(MedusaError.Types.INVALID_DATA, message);
}

/** Per-module-instance registry. Construct one per container; there is no global. */
export class B2BExtensionRegistry {
  #extensions: B2BExtension[] = [];
  #keys = new Map<string, string>();

  register(extension: B2BExtension): this {
    const id = (extension as { id?: unknown })?.id;
    if (typeof id !== "string" || !ID.test(id))
      invalid(
        `Invalid B2B extension id ${JSON.stringify(id)}: use lowercase letters, digits, "_", "-" or "."`,
      );
    if (this.#extensions.some((e) => e.id === id))
      invalid(`B2B extension "${id}" is already registered`);
    for (const route of extension.storeRoutes ?? []) {
      if (
        !/^\/store\/[a-z][a-z0-9-]*(?:\/[a-z0-9_-]+)*$/.test(route.path) ||
        !Array.isArray(route.methods) || !route.methods.length ||
        route.methods.some((method) => !["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"].includes(method)) ||
        (route.prefix !== undefined && typeof route.prefix !== "boolean")
      ) invalid(`B2B extension "${id}" declares an invalid Store route`);
    }
    if (
      extension.order !== undefined &&
      (typeof extension.order !== "number" || !Number.isFinite(extension.order))
    )
      invalid(`B2B extension "${id}" order must be a finite number`);
    if (extension.placementApproval !== undefined && extension.placementApproval !== true)
      invalid(`B2B extension "${id}" placementApproval must be true when declared`);
    const keys = [...(extension.commercial_keys ?? [])];
    for (const key of keys) {
      if (typeof key !== "string" || !KEY.test(key))
        invalid(`B2B extension "${id}" commercial key "${key}" is malformed`);
      if (B2B_RESERVED_CONTEXT_KEYS.includes(key))
        invalid(`Commercial key "${key}" is reserved by Manta Core`);
      const owner = this.#keys.get(key);
      if (owner)
        invalid(
          `Commercial key "${key}" is already owned by extension "${owner}"`,
        );
    }
    if (new Set(keys).size !== keys.length)
      invalid(`B2B extension "${id}" declares a commercial key twice`);
    const feature = extension.feature;
    if (feature !== undefined) {
      if (
        typeof feature?.key !== "string" ||
        !FEATURE.test(feature.key) ||
        typeof feature.label !== "string" ||
        !feature.label.trim() ||
        (feature.isEnabled !== undefined && typeof feature.isEnabled !== "function") ||
        (feature.setEnabled !== undefined && typeof feature.setEnabled !== "function")
      )
        invalid(`B2B extension "${id}" feature needs a valid key and label`);
      if (this.#extensions.some((e) => e.feature?.key === feature.key))
        invalid(`B2B feature "${feature.key}" is already declared`);
    }
    const lifecycle = (["prepareCheckout", "completeCheckout", "compensateCheckout"] as const)
      .filter((hook) => typeof extension[hook] === "function");
    if (lifecycle.length && lifecycle.length !== 3)
      invalid(
        `B2B extension "${id}" must declare prepareCheckout, completeCheckout and compensateCheckout together`,
      );
    for (const key of keys) this.#keys.set(key, id);
    this.#extensions.push(
      Object.freeze({
        ...extension,
        commercial_keys: Object.freeze(keys),
        ...(extension.storeRoutes ? { storeRoutes: Object.freeze(extension.storeRoutes.map((route) =>
          Object.freeze({ ...route, methods: Object.freeze([...route.methods]) }))) } : {}),
      }),
    );
    this.#extensions.sort(
      (a, b) =>
        (a.order ?? 0) - (b.order ?? 0) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    );
    return this;
  }

  /** Execution order: ascending `order`, then id. */
  list(): readonly B2BExtension[] {
    return Object.freeze([...this.#extensions]);
  }

  has(
    hook:
      | "authorizeEmployeePlacement"
      | "authorizeCompanyAction"
      | "validatePurchase"
      | "validateRegistration"
      | "validateBuyerGrant"
      | "commercialContext"
      | CheckoutHook,
  ) {
    return this.#extensions.some((e) => typeof e[hook] === "function");
  }

  async authorizeEmployeePlacement(input: B2BPurchaseInput, context: B2BExtensionContext): Promise<boolean> {
    const providers = this.#extensions.filter(e => typeof e.authorizeEmployeePlacement === "function");
    if (!providers.length) return true;
    for (const extension of providers) {
      if (await extension.authorizeEmployeePlacement!(protectedCopy(input), context) !== true) return false;
    }
    return true;
  }

  /** An optional refusal-only policy; Core identity checks remain authoritative. */
  async authorizeCompanyAction(input: B2BCompanyActionInput, context: B2BExtensionContext): Promise<void> {
    await this.#validate("authorizeCompanyAction", input, context);
  }

  /** Sequential; the first refusal wins. Return values are ignored on purpose. */
  async validatePurchase(
    input: B2BPurchaseInput,
    context: B2BExtensionContext,
  ): Promise<void> {
    await this.#validate("validatePurchase", input, context);
  }

  async validateRegistration(
    input: B2BRegistrationInput,
    context: B2BExtensionContext,
  ): Promise<void> {
    await this.#validate("validateRegistration", input, context);
  }

  async validateBuyerGrant(
    input: B2BBuyerGrantInput,
    context: B2BExtensionContext,
  ): Promise<void> {
    await this.#validate("validateBuyerGrant", input, context);
  }

  /** Holds every lifecycle extension in order. A refusal releases the receipts
   * already obtained (reverse order) before propagating. */
  async prepareCheckout(
    input: B2BCheckoutPrepareInput,
    context: B2BExtensionContext,
    options: CheckoutPreparationOptions = {},
  ): Promise<B2BCheckoutReceipts> {
    const receipts: Record<string, B2BCheckoutReceipt> = {};
    for (const extension of this.#extensions) {
      if (!extension.prepareCheckout) continue;
      try {
        const receipt = await extension.prepareCheckout(
          protectedCopy(input),
          context,
        );
        // An optional extension can be installed without participating in this
        // cart (for example no credit selected or another payment provider).
        if (receipt === undefined) continue;
        receipts[extension.id] = serializableReceipt(
          extension.id,
          receipt,
        );
      } catch (error) {
        if(typeof error==="object" && error!==null)compensatedPreparations.delete(error);
        // The gateway's fencing claim precedes ALL release effects. A stale
        // worker must never compensate the successor's idempotent receipt.
        const claimed = options.claimFailureCompensation
          ? await options.claimFailureCompensation(protectedCopy(receipts))
          : true;
        if(claimed)await this.compensateCheckout(receipts, input.idempotency_key, context);
        const refusal = MedusaError.isMedusaError(error) ? error : new MedusaError(
          MedusaError.Types.NOT_ALLOWED,
          `Refused by extension "${extension.id}": ${
            (error as Error)?.message ?? String(error)
          }`,
        );
        if(claimed)compensatedPreparations.add(refusal);
        throw refusal;
      }
    }
    return Object.freeze(receipts);
  }

  /** Commits each receipt; extensions without a receipt are skipped. */
  async completeCheckout(
    receipts: B2BCheckoutReceipts,
    orderId: string,
    idempotencyKey: string,
    context: B2BExtensionContext,
  ): Promise<void> {
    for (const extension of this.#extensions) {
      if (!extension.completeCheckout || !(extension.id in receipts)) continue;
      await extension.completeCheckout(
        protectedCopy({
          receipt: receipts[extension.id],
          order_id: orderId,
          idempotency_key: idempotencyKey,
        }),
        context,
      );
    }
  }

  /** Releases exactly the given receipts, reverse order. Every release is
   * attempted; the first failure is rethrown afterwards. */
  async compensateCheckout(
    receipts: B2BCheckoutReceipts,
    idempotencyKey: string,
    context: B2BExtensionContext,
  ): Promise<void> {
    let failure: unknown;
    for (const extension of [...this.#extensions].reverse()) {
      if (!extension.compensateCheckout || !(extension.id in receipts)) continue;
      try {
        await extension.compensateCheckout(
          protectedCopy({
            receipt: receipts[extension.id],
            idempotency_key: idempotencyKey,
          }),
          context,
        );
      } catch (error) {
        failure ??= error;
      }
    }
    if (failure) {
      if(typeof failure==="object" && failure!==null)compensatedPreparations.delete(failure);
      throw failure;
    }
  }

  async #validate(
    hook: "authorizeCompanyAction" | "validatePurchase" | "validateRegistration" | "validateBuyerGrant",
    input: unknown,
    context: B2BExtensionContext,
  ) {
    for (const extension of this.#extensions) {
      const validate = extension[hook] as
        | ((i: unknown, c: B2BExtensionContext) => unknown)
        | undefined;
      if (!validate) continue;
      try {
        await validate(protectedCopy(input), context);
      } catch (error) {
        if (MedusaError.isMedusaError(error)) throw error;
        throw new MedusaError(
          MedusaError.Types.NOT_ALLOWED,
          `Refused by extension "${extension.id}": ${
            (error as Error)?.message ?? String(error)
          }`,
        );
      }
    }
  }

  /** Merged attributes of all contributors, validated against declared keys. */
  async commercialContext(
    input: B2BCommercialInput,
    context: B2BExtensionContext,
  ): Promise<B2BCommercialAttributes> {
    const merged: B2BCommercialAttributes = {};
    for (const extension of this.#extensions) {
      if (!extension.commercialContext) continue;
      const result = await extension.commercialContext(
        protectedCopy(input),
        context,
      );
      if (result === undefined || result === null) continue;
      if (typeof result !== "object" || Array.isArray(result))
        invalid(`B2B extension "${extension.id}" must return an object`);
      for (const [key, value] of Object.entries(result)) {
        if (!extension.commercial_keys?.includes(key))
          invalid(
            `B2B extension "${extension.id}" returned undeclared or reserved key "${key}"`,
          );
        if (
          !isScalar(value) &&
          !(Array.isArray(value) && value.every(isScalar))
        )
          invalid(
            `B2B extension "${extension.id}" key "${key}" must be a scalar or a scalar array`,
          );
        merged[key] = Array.isArray(value)
          ? Object.freeze([...value])
          : (value as B2BCommercialAttributes[string]);
      }
    }
    return merged;
  }
}

/** Programmatic registration on the `b2b_core` module instance of a container. */
export function registerB2BExtension(
  scope: { resolve: (key: string) => unknown },
  extension: B2BExtension,
): B2BExtension {
  const service = scope.resolve("b2b_core") as {
    extensions?: B2BExtensionRegistry;
  };
  if (!service?.extensions)
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      "The b2b_core module does not expose an extension registry",
    );
  service.extensions.register(extension);
  return extension;
}
