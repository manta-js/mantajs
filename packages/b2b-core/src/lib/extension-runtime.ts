import { checkoutActor } from "./checkout-actor";
import { requireCompany } from "./context";
import type { MedusaContainer } from "@medusajs/framework/types";
import {
  protectedCopy,
  type B2BExtensionRegistry,
} from "../extensions/registry";
import type {
  B2BActor,
  B2BBuyerGrantInput,
  B2BOrigin,
  B2BPurchaseInput,
  B2BPurchaseItem,
  B2BPurchaseOperation,
  B2BRegistrationInput,
} from "../extensions/types";

type Scope = Pick<MedusaContainer, "resolve"> & {
  hasRegistration?: (name: string) => boolean;
};

/** The registry of this container's b2b_core instance, if any.
 *
 * Fail closed: only an explicitly absent `b2b_core` registration (awilix
 * `hasRegistration` returns false) means "no extensions". Any error thrown while
 * resolving a registered module (failed construction, invalid extension option,
 * broken dependency) propagates, so a purchase/registration/grant is refused
 * instead of silently skipping the policies. A scope without `hasRegistration`
 * (hand-made test scope) is resolved directly and its errors propagate too. */
export function extensionRegistry(
  scope: Scope,
): B2BExtensionRegistry | undefined {
  if (
    typeof scope.hasRegistration === "function" &&
    !scope.hasRegistration("b2b_core")
  )
    return undefined;
  const service = scope.resolve("b2b_core") as
    | { extensions?: unknown }
    | undefined;
  const registry = service?.extensions as B2BExtensionRegistry | undefined;
  // Duck-typed: a consumer may load the registry class through another module copy.
  return typeof registry?.has === "function" ? registry : undefined;
}

/** Independent frozen copy for a public workflow hook payload. Hook handlers never
 * receive a reference to data that later steps use, so mutating (or trying to
 * mutate) the payload cannot redirect the authorized operation. */
export function hookSnapshot<T>(value: T | null | undefined): T | null {
  return value === null || value === undefined ? null : protectedCopy(value);
}

const nullable = <T>(value: T | undefined | null): T | null => value ?? null;
const numberOrNull = (value: unknown): number | null => {
  if (value === null || value === undefined) return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};
const items = (list: any[] | undefined | null): B2BPurchaseItem[] =>
  (list ?? []).map((item) => ({
    variant_id: nullable(item.variant_id),
    quantity: Number(item.quantity),
    unit_price: numberOrNull(item.unit_price),
  }));

/** Cart completion input; `company` null means a personal (B2C) cart. */
export function checkoutPurchaseInput(
  cart: Record<string, any>,
  company: { company_id: string; customer_id: string } | null,
): B2BPurchaseInput {
  const customerId = company?.customer_id ?? nullable(cart.customer_id);
  return protectedCopy({
    schema_version: 1,
    operation: "cart.complete",
    commerce_type: company ? "b2b" : "b2c",
    company_id: company?.company_id ?? null,
    customer_id: customerId,
    actor: customerId
      ? { type: "customer", id: customerId }
      : { type: "customer", id: null, unknown: true },
    origin: "store",
    cart_id: nullable(cart.id),
    currency_code: nullable(cart.currency_code),
    region_id: nullable(cart.region_id),
    sales_channel_id: nullable(cart.sales_channel_id),
    email: nullable(cart.email) || null,
    items: items(cart.items),
    total: numberOrNull(cart.total),
  });
}

/** Backend Company order/draft input, built from the prepared (trusted) native input. */
export function backendPurchaseInput(
  operation: Extract<B2BPurchaseOperation, "order.create" | "draft.create">,
  prepared: Record<string, any>,
  email?: string | null,
): B2BPurchaseInput {
  const context = prepared.metadata?.b2b_context ?? {};
  const actor: B2BActor = context.actor_id
    ? { type: context.actor_type, id: context.actor_id }
    : { type: context.actor_type ?? "system", id: null, unknown: true };
  return protectedCopy({
    schema_version: 1,
    operation,
    commerce_type: "b2b",
    company_id: context.company_id,
    customer_id: nullable(context.customer_id),
    actor,
    origin: (context.origin ?? "system") as B2BOrigin,
    cart_id: null,
    currency_code: nullable(prepared.currency_code),
    region_id: nullable(prepared.region_id),
    sales_channel_id: nullable(prepared.sales_channel_id),
    email: email || null,
    items: items(prepared.items),
    total: null,
  });
}

export function registrationInput(
  input: Record<string, any>,
): B2BRegistrationInput {
  return protectedCopy({
    schema_version: 1,
    operation: "company.register",
    customer_id: input.customer_id,
    actor: { type: "customer", id: input.customer_id },
    origin: "store",
    company: {
      name: input.name,
      currency_code: input.currency_code,
      billing_address: { ...(input.billing_address ?? {}) },
    },
  });
}

export async function validatePurchase(scope: Scope, input: B2BPurchaseInput) {
  await extensionRegistry(scope)?.validatePurchase(input, {
    container: scope as MedusaContainer,
  });
}

/** Checkout validation; call under the checkout lock, after the actor recheck. */
export async function validateCheckoutPurchase(
  scope: Scope,
  cart: Record<string, any>,
  company: { company_id: string; customer_id: string } | null,
) {
  const registry = extensionRegistry(scope);
  if (!registry?.has("validatePurchase")) return;
  await registry.validatePurchase(checkoutPurchaseInput(cart, company), {
    container: scope as MedusaContainer,
  });
}

/** Authoritative adapter for native completion, including calls bypassing the Company wrapper. */
export async function validateNativeCheckoutPurchase(
  scope: Scope,
  cart: Record<string, any>,
) {
  const service = scope.resolve("b2b_core") as any;
  const [binding] = await service.listCartContexts({ cart_id: cart.id });
  const actor = checkoutActor(cart.id, binding?.company_id);
  if (actor) {
    await requireCompany(
      scope as MedusaContainer,
      actor.company_id,
      actor.customer_id,
    );
    await validateCheckoutPurchase(scope, cart, actor);
    return;
  }
  // Cart.customer_id and CartContext.customer_id are historical provenance.
  // A native invocation alone proves no current customer, including for B2C.
  const purchase = checkoutPurchaseInput(
    cart,
    binding
      ? { company_id: binding.company_id, customer_id: binding.customer_id }
      : null,
  );
  await validatePurchase(
    scope,
    protectedCopy({
      ...purchase,
      customer_id: null,
      actor: { type: "system", id: null, unknown: true },
    }),
  );
}

/** Adds extension attributes to a Core price/promotion context.
 * `core` must be the full Core context (before promotion-specific pruning). */
export async function commercialAttributes(
  scope: Scope,
  target: "pricing" | "promotion",
  core: Record<string, any>,
  customerHint?: { id?: string | null } | null,
) {
  const registry = extensionRegistry(scope);
  if (!registry?.has("commercialContext")) return {};
  const b2b = core.commerce_type === "b2b";
  return registry.commercialContext(
    {
      schema_version: 1,
      target,
      commerce_type: b2b ? "b2b" : "b2c",
      company_id: b2b ? (core.company_id ?? null) : null,
      company_group_ids: b2b ? [...(core.company_group_ids ?? [])] : [],
      customer_id: core.customer?.id ?? customerHint?.id ?? null,
    },
    { container: scope as MedusaContainer },
  );
}

/** Buyer activation input, built from the Company and native Customer loaded by Core.
 * `actor`/`origin` come from the trusted caller (Admin route: authenticated user). */
export function buyerGrantInput(
  company: Record<string, any>,
  customer: Record<string, any>,
  provenance: {
    actor_id?: string | null;
    actor_type?: string;
    origin?: string;
  },
  alreadyActive: boolean,
): B2BBuyerGrantInput {
  const type = (["customer", "user", "system"] as const).find(
    (t) => t === provenance.actor_type,
  );
  const actor: B2BActor =
    type && provenance.actor_id
      ? { type, id: provenance.actor_id }
      : { type: type ?? "system", id: null, unknown: true };
  return protectedCopy({
    schema_version: 1,
    operation: "buyer.grant",
    actor,
    origin: (provenance.origin ?? "system") as B2BOrigin,
    already_active: alreadyActive,
    company: {
      id: company.id,
      name: nullable(company.name),
      status: nullable(company.status),
      currency_code: nullable(company.currency_code),
    },
    customer: {
      id: customer.id,
      email: nullable(customer.email),
      has_account: !!customer.has_account,
    },
  });
}
