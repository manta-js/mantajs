import { stripeProvider } from "./stripe-projection";
import { assertPaymentCartMutable,verifyPaymentAttempt } from "./company-payment-authorization";
import { authorizeCompanyCartMutation } from "./extension-runtime";
import type { MedusaContainer } from "@medusajs/framework/types";
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils";
import { core, fail, getCart, requireCart, type CompanyActor } from "./context";
import { assertCheckoutContact } from "./checkout-contact";
import {
  assertPurchaseOpen,
  type CartPurchaseStateDTO,
  type HoldCartInput,
  type HoldCartResult,
} from "../modules/b2b-core/cart-hold";

/** Server-side state, read from the database on every call. */
export async function getCartPurchaseState(
  scope: MedusaContainer,
  cartId: string,
): Promise<CartPurchaseStateDTO> {
  return await core(scope).getPurchaseState(cartId);
}

/** 409 `cart_held` / `cart_transferred`. Reads stay on requireCart; only mutations call this.
 * A check is a snapshot: mutating callers run it under the native cart_id lock. */
export async function assertCartPurchasable(
  scope: MedusaContainer,
  cartId: string,
): Promise<void> {
  assertPurchaseOpen((await getCartPurchaseState(scope, cartId)).state);
}

/** requireCart for mutations: same Company/Buyer checks, then the purchase guard. */
export async function requirePurchasableCart(
  scope: MedusaContainer,
  companyId: string,
  cartId: string,
  customerId?: string,
) {
  const cart = await requireCart(scope, companyId, cartId, customerId);
  await assertCartPurchasable(scope, cart.id);
  return cart;
}

/** Check the session through the authorized cart, never by accepting a free session ID. */
export function assertCartPaymentSession(
  cart: any,
  sessionId: string,
  collectionId?: string,
) {
  const collection = cart.payment_collection;
  if (
    !collection ||
    (collectionId && collection.id !== collectionId) ||
    !collection.payment_sessions?.some(
      (session: any) => session.id === sessionId,
    )
  )
    fail("Payment session not found in this company cart");
  if (collection.payment_sessions.find((session: any) => session.id === sessionId)?.provider_id === stripeProvider)
    fail("Submit card details directly to Stripe");
  return collection;
}

export type CompanyCartMutationInput = {
  company_id: string;
  cart_id: string;
  customer_id: string;
  line_ids?: string[];
  checkout_contact?: boolean;
  payment_session?: { id: string; collection_id?: string };
};

/** Checks of the Core Cart mutation wrappers. They run it after acquiring the raw
 * cart_id lock, the key of native cart mutators, native completion and holdCompanyCart
 * callers: no hold, write or completion can land between these checks and the write. */
export async function guardCompanyCartMutation(
  scope: MedusaContainer,
  input: CompanyCartMutationInput,
): Promise<{ cart_id: string; payment_collection_id: string | null }> {
  const cart = await requirePurchasableCart(
    scope,
    input.company_id,
    input.cart_id,
    input.customer_id,
  );
  const paymentAttempt=await assertPaymentCartMutable(scope,cart.id,input.payment_session?.id);
  if(paymentAttempt && input.payment_session){
    // Same-session client data completes an already admitted payment; it is
    // not an ordinary cart.prepare edit of an approved candidate.
    await verifyPaymentAttempt(scope,paymentAttempt,cart,input);
  }else await authorizeCompanyCartMutation(scope, input);
  if (cart.completed_at)
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Completed carts cannot be modified",
    );
  if (
    input.line_ids?.some(
      (lineId) => !cart.items?.some((item: any) => item.id === lineId),
    )
  )
    fail("Line item not in this cart");
  if (input.checkout_contact) assertCheckoutContact(cart);
  const collection = input.payment_session
    ? assertCartPaymentSession(
        cart,
        input.payment_session.id,
        input.payment_session.collection_id,
      )
    : cart.payment_collection;
  return { cart_id: cart.id, payment_collection_id: collection?.id ?? null };
}

/** Guard of native mutators' `validate` hooks. Only B2B Carts (CartContext binding or
 * B2B metadata) are checked; B2C Carts are never held and stay untouched. */
export async function assertNativeCartMutable(
  scope: MedusaContainer,
  cart: { id?: string; metadata?: Record<string, any> | null } | undefined,
): Promise<void> {
  if (!cart?.id) return;
  const [binding] = await core(scope).listCartContexts({ cart_id: cart.id });
  if (binding || cart.metadata?.b2b_context){
    await assertCartPurchasable(scope, cart.id);
    await assertPaymentCartMutable(scope,cart.id);
  }
}

/** True when native completion already produced an order for this Cart (replay). */
export async function cartHasOrder(
  scope: MedusaContainer,
  cart: { id: string; completed_at?: unknown },
): Promise<boolean> {
  if (cart.completed_at) return true;
  const { data } = await scope
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({
      entity: "order_cart",
      fields: ["order_id"],
      filters: { cart_id: cart.id },
    });
  return Boolean(data[0]?.order_id);
}

export type HoldCompanyCartInput = HoldCartInput & { actor: CompanyActor };

/** Places a hold on an open Company Cart. The caller must hold the native lock
 * `cart_id` (acquireLockStep key, executeOnSubWorkflow when nested) so no
 * mutation or completion runs between these checks and the hold. Customer actors
 * are checked as Buyers; user/system actors must be authenticated by the caller.
 * Every actor needs an active Company here: `b2b_core.holdCart` is the trusted
 * primitive and only re-checks CartContext ownership and Company existence. */
export async function holdCompanyCart(
  scope: MedusaContainer,
  input: HoldCompanyCartInput,
): Promise<HoldCartResult> {
  const { actor, ...hold } = input;
  let cart: { id: string; completed_at?: unknown; metadata?: any };
  if (actor.type === "customer")
    cart = await requireCart(scope, hold.company_id, hold.cart_id, actor.id);
  else {
    const company = await core(scope)
      .retrieveCompany(hold.company_id)
      .catch(() => null);
    if (!company || company.status !== "active")
      fail("Company access is not available");
    cart = await getCart(scope, hold.cart_id);
    const owner = cart.metadata?.b2b_context?.company_id;
    if (owner && owner !== hold.company_id)
      fail("Business cart attribution is inconsistent");
  }
  if (await cartHasOrder(scope, cart))
    throw new MedusaError(
      MedusaError.Types.CONFLICT,
      "Completed carts cannot be held",
      "cart_completed",
    );
  await assertPaymentCartMutable(scope,hold.cart_id);
  // The module re-checks CartContext ownership and Company existence in its transaction.
  return await core(scope).holdCart(hold);
}
