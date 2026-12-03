import { createHash } from "node:crypto";
import { MedusaError } from "@medusajs/framework/utils";
import { getCart } from "./context";
import { cartHasOrder } from "./cart-hold";
import { validateNativeCheckoutPurchase } from "./extension-runtime";
import type { MedusaContainer } from "@medusajs/framework/types";
import type { B2BPurchaseInput } from "../extensions/types";
import { withCheckoutActor, type CheckoutActor } from "./checkout-actor";

export type CheckoutEnvelope = {
  checked: CheckoutActor;
  purchase: B2BPurchaseInput | null;
  owner_id: string;
  cart_fingerprint: string;
};
/** Normalize JSON scalars (including Dates/BigNumber DTOs) and object key order.
 * Keep every projected value, including timestamps and metadata; this is a
 * conservative stale-child guard, never a receipt allowing policy validation to skip. */
export function checkoutCartFingerprint(cart: unknown): string {
  const sort = (value: any): any => {
    if (Array.isArray(value)) return value.map(sort);
    if (value && typeof value === "object")
      return Object.fromEntries(
        Object.keys(value)
          .sort()
          .map((key) => [key, sort(value[key])]),
      );
    return value;
  };
  return createHash("sha256")
    .update(JSON.stringify(sort(JSON.parse(JSON.stringify(cart)))))
    .digest("hex");
}

/** Only a server-created, parent-persisted envelope reaches this adapter. */
export async function invokeCompanyCheckout<T>(
  envelope: CheckoutEnvelope,
  container: MedusaContainer,
  run: () => Promise<T>,
): Promise<T> {
  return withCheckoutActor(
    envelope.checked,
    container,
    async () => {
      const cart = await getCart(container, envelope.checked.cart_id);
      if (!(await cartHasOrder(container, cart))) {
        if (checkoutCartFingerprint(cart) !== envelope.cart_fingerprint)
          throw new MedusaError(
            MedusaError.Types.CONFLICT,
            "Cart changed since checkout snapshot; reconcile the interrupted checkout before starting a new attempt",
            "checkout_cart_changed",
          );
        // A restored native hook may already be checkpointed. Always validate here
        // too: identical cart data says nothing about current commercial policies.
        await validateNativeCheckoutPurchase(container, cart);
      }
      return run();
    },
    envelope.owner_id,
  );
}
