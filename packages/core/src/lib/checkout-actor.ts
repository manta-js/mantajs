import { installCompanyPaymentGuard } from "./company-payment-guard";
import { Modules } from "@medusajs/framework/utils";
import { AsyncLocalStorage } from "node:async_hooks";
import type { MedusaContainer } from "@medusajs/framework/types";
import { fail, requireCart } from "./context";

/** Private server envelope, persisted as the parent step input. Never read from
 * Cart metadata or native additional_data. The HTTP wrapper authenticates its actor. */
export type CheckoutActor = Readonly<{
  company_id: string;
  cart_id: string;
  customer_id: string;
}>;
const actors = new AsyncLocalStorage<CheckoutActor>();

/** Caller holds the Company checkout and native Cart locks. Recheck on every
 * invocation, including a restored parent: async local state is not durable. */
export async function withCheckoutActor<T>(
  input: CheckoutActor,
  container: MedusaContainer,
  invoke: () => Promise<T>,
  ownerId?: string,
): Promise<T> {
  if (ownerId) {
    const locking = container.resolve(Modules.LOCKING);
    // Same-owner reacquisition after a checkpoint. No lease can elapse while
    // this invocation is still writing. The parent releases/compensates both
    // locks; a dead owner requires persisted replay or explicit reconciliation.
    await locking.acquire(`b2b-checkout:${input.cart_id}`, {
      ownerId,
      expire: 0,
    });
    await locking.acquire(input.cart_id, { ownerId, expire: 0 });
  }
  if(typeof container.hasRegistration === "function" && container.hasRegistration(Modules.PAYMENT))installCompanyPaymentGuard(container);
  await requireCart(
    container,
    input.company_id,
    input.cart_id,
    input.customer_id,
  );
  const actor = Object.freeze({
    company_id: input.company_id,
    cart_id: input.cart_id,
    customer_id: input.customer_id,
  });
  return actors.run(actor, invoke);
}

/** A context for a different cart/company is an orchestration error, never a
 * reason to fall back to the historical creator. */
export function checkoutActor(
  cartId: string,
  companyId?: string,
): CheckoutActor | undefined {
  const actor = actors.getStore();
  if (actor && (actor.cart_id !== cartId || actor.company_id !== companyId))
    fail("Checkout actor does not match the Company cart");
  return actor;
}
