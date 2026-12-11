import { MedusaError } from "@medusajs/framework/utils";
import type {
  B2BCommercialAttributes,
  B2BCommercialInput,
  B2BExtension,
  B2BBuyerGrantInput,
  B2BExtensionContext,
  B2BPurchaseInput,
  B2BRegistrationInput,
} from "./types";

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
    if (
      extension.order !== undefined &&
      (typeof extension.order !== "number" || !Number.isFinite(extension.order))
    )
      invalid(`B2B extension "${id}" order must be a finite number`);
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
    for (const key of keys) this.#keys.set(key, id);
    this.#extensions.push(
      Object.freeze({ ...extension, commercial_keys: Object.freeze(keys) }),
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
      | "validatePurchase"
      | "validateRegistration"
      | "validateBuyerGrant"
      | "commercialContext",
  ) {
    return this.#extensions.some((e) => typeof e[hook] === "function");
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

  async #validate(
    hook: "validatePurchase" | "validateRegistration" | "validateBuyerGrant",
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
