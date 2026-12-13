import { initialPaymentHold, verifiedPaymentActor } from "./company-payment-authorization";
import { MedusaError } from "@medusajs/framework/utils";
import { companyRole, assertRolePlacement } from "./company-roles";
import { assertCheckoutCreditOwners } from "../extensions/checkout-credit-owner";
import { checkoutActor } from "./checkout-actor";
import { requireCompany } from "./context";
import type { MedusaContainer } from "@medusajs/framework/types";
import {
  protectedCopy,
  type B2BExtensionRegistry,
} from "../extensions/registry";
import type {
  B2BActor,
  B2BCompanyActionInput,
  B2BBuyerGrantInput,
  B2BCheckoutPrepareInput,
  B2BCheckoutReceipts,
  B2BOrigin,
  B2BProposedItem,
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

/** Complete cart after a Company add/update mutation, one entry per variant
 * (native line actions merge a variant into its existing line). `proposed` are the
 * requested lines; for an update, `replace` gives the line and its new quantity
 * (nothing is added). Validated before any write: total is null. */
export function cartItemsPurchaseInput(
  cart: Record<string, any>,
  company: { company_id: string; customer_id: string },
  proposed: readonly B2BProposedItem[],
  replace?: { line_id: string; quantity: number },
): B2BPurchaseInput {
  const merged = new Map<string, { quantity: number; unit_price: number | null }>();
  const add = (variant: string, quantity: number, price: number | null) => {
    const current = merged.get(variant);
    merged.set(variant, {
      quantity: (current?.quantity ?? 0) + quantity,
      unit_price: current?.unit_price ?? price,
    });
  };
  const free: B2BPurchaseItem[] = [];
  for (const line of cart.items ?? []) {
    const quantity =
      replace && line.id === replace.line_id
        ? Number(replace.quantity)
        : Number(line.quantity);
    if (!(quantity > 0)) continue;
    if (line.variant_id) add(line.variant_id, quantity, numberOrNull(line.unit_price));
    else free.push({ variant_id: null, quantity, unit_price: numberOrNull(line.unit_price) });
  }
  if (!replace)
    for (const item of proposed) add(item.variant_id, Number(item.quantity), null);
  return protectedCopy({
    schema_version: 1,
    operation: "cart.items.update",
    commerce_type: "b2b",
    company_id: company.company_id,
    customer_id: company.customer_id,
    actor: { type: "customer", id: company.customer_id },
    origin: "store",
    cart_id: nullable(cart.id),
    currency_code: nullable(cart.currency_code),
    region_id: nullable(cart.region_id),
    sales_channel_id: nullable(cart.sales_channel_id),
    email: nullable(cart.email) || null,
    items: [
      ...[...merged].map(([variant_id, line]) => ({ variant_id, ...line })),
      ...free,
    ],
    proposed_items: proposed.map((item) => ({
      variant_id: item.variant_id,
      quantity: Number(item.quantity),
    })),
    total: null,
  });
}

/** Read-only policy check of a Company Cart mutation; skipped without validators. */
export async function validateCartItemsPurchase(
  scope: Scope,
  ...args: Parameters<typeof cartItemsPurchaseInput>
) {
  const registry = extensionRegistry(scope);
  if (!registry?.has("validatePurchase")) return;
  await registry.validatePurchase(cartItemsPurchaseInput(...args), {
    container: scope as MedusaContainer,
  });
}

/** Stable across retries of one placement; never random. */
export function checkoutIdempotencyKey(cart: Record<string, any>) {
  const placement = cart.metadata?.b2b_placement;
  return `manta-checkout:${cart.id}:${
    typeof placement === "string" && placement ? placement : "native"
  }`;
}

/** Same snapshot as `validatePurchase` at checkout, plus native credit lines. */
export function checkoutPrepareInput(
  cart: Record<string, any>,
  purchase: B2BPurchaseInput,
): B2BCheckoutPrepareInput {
  return protectedCopy({
    ...purchase,
    operation: "cart.complete",
    credit_lines: (cart.credit_lines ?? []).map((line: any) => ({
      id: line.id,
      reference: nullable(line.reference),
      reference_id: nullable(line.reference_id),
      amount: Number(line.amount),
    })),
    idempotency_key: checkoutIdempotencyKey(cart),
  });
}

/** Holds for native completion. Same actor rules as `validateNativeCheckoutPurchase`. */
export async function prepareNativeCheckout(
  scope: Scope,
  cart: Record<string, any>,
): Promise<{ receipts: B2BCheckoutReceipts; idempotency_key: string; payment_attempt_id?:string } | undefined> {
  const durable = await initialPaymentHold(scope as MedusaContainer,cart);
  if(durable)return durable;
  const registry = extensionRegistry(scope);
  if (!registry?.has("prepareCheckout")) return undefined;
  const input = checkoutPrepareInput(
    cart,
    await nativeCheckoutPurchaseInput(scope, cart),
  );
  const receipts = await registry.prepareCheckout(input, {
    container: scope as MedusaContainer,
  });
  return { receipts, idempotency_key: input.idempotency_key };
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

/** Called under the native cart lock after requireCart verified this exact actor. */
export async function authorizeCompanyCartMutation(scope: Scope, input: {company_id:string;customer_id:string;cart_id:string}) {
  const registry=extensionRegistry(scope);
  if (!registry?.has("authorizeCompanyAction")) return;
  const service=scope.resolve("b2b_core") as {listBuyers(filters:Record<string,unknown>,config:Record<string,unknown>):Promise<any[]>};
  const [buyer]=await service.listBuyers({company_id:input.company_id,customer_id:input.customer_id,active:true},{take:1});
  if(!buyer) throw new MedusaError(MedusaError.Types.NOT_ALLOWED,"Company membership is no longer active");
  const action:B2BCompanyActionInput={schema_version:1,...input,buyer_id:buyer.id,origin:"store",action:"cart.prepare"};
  await registry.authorizeCompanyAction(action,{container:scope as MedusaContainer});
}

export async function validatePurchase(scope: Scope, input: B2BPurchaseInput) {
  const registry = extensionRegistry(scope);
  if (input.commerce_type === "b2b" && input.company_id && input.actor.type === "customer" &&
      (input.operation === "cart.complete" || input.operation === "order.create")) {
    const service = scope.resolve("b2b_core") as { listBuyers(filters: Record<string, unknown>, config: Record<string, unknown>): Promise<any[]> };
    const [buyer] = await service.listBuyers({ company_id: input.company_id, customer_id: input.actor.id, active: true }, { take: 1 });
    if (!buyer) throw new MedusaError(MedusaError.Types.NOT_ALLOWED,"Company membership is no longer active");
    await assertRolePlacement(companyRole(buyer.role), registry ? () => registry.authorizeEmployeePlacement(input, { container: scope as MedusaContainer }) : undefined);
  }
  await registry?.validatePurchase(input, {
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
  if (company) assertCheckoutCreditOwners(cart.credit_lines, registry);
  await validatePurchase(scope, checkoutPurchaseInput(cart, company));
}

/** Purchase snapshot of a native completion, including calls bypassing the Company wrapper. */
async function nativeCheckoutPurchaseInput(
  scope: Scope,
  cart: Record<string, any>,
): Promise<B2BPurchaseInput> {
  const service = scope.resolve("b2b_core") as any;
  const [binding] = await service.listCartContexts({ cart_id: cart.id });
  const actor = binding ? await verifiedPaymentActor(scope as MedusaContainer,cart,binding.company_id) : checkoutActor(cart.id,binding?.company_id);
  if (actor) {
    await requireCompany(
      scope as MedusaContainer,
      actor.company_id,
      actor.customer_id,
    );
    return checkoutPurchaseInput(cart, actor);
  }
  // Cart.customer_id and CartContext.customer_id are historical provenance.
  // A native invocation alone proves no current customer, including for B2C.
  const purchase = checkoutPurchaseInput(
    cart,
    binding
      ? { company_id: binding.company_id, customer_id: binding.customer_id }
      : null,
  );
  return protectedCopy({
    ...purchase,
    customer_id: null,
    actor: { type: "system", id: null, unknown: true },
  });
}

/** Authoritative adapter for native completion, including calls bypassing the Company wrapper. */
export async function validateNativeCheckoutPurchase(
  scope: Scope,
  cart: Record<string, any>,
) {
  const input = await nativeCheckoutPurchaseInput(scope, cart);
  if (input.commerce_type === "b2b") {
    assertCheckoutCreditOwners(cart.credit_lines, extensionRegistry(scope));
    // Native payment callbacks or direct workflow calls must not inherit the
    // historical creator's Admin rights. The Company wrapper supplies a checked,
    // server-persisted actor envelope on initial execution and workflow replay.
    if (input.actor.type !== "customer" || !input.actor.id)
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED,"Company cart completion requires an authenticated Buyer");
  }
  await validatePurchase(scope, input);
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
