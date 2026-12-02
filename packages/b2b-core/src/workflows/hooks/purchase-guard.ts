import { StepResponse } from "@medusajs/framework/workflows-sdk";
import type { MedusaContainer } from "@medusajs/framework/types";
import {
  addToCartWorkflow,
  updateCartWorkflow,
  updateLineItemInCartWorkflow,
  addShippingMethodToCartWorkflow,
  updateCartPromotionsWorkflow,
  updateTaxLinesWorkflow,
} from "@medusajs/medusa/core-flows";
import { assertNativeCartMutable } from "../../lib/cart-hold";

/** Native mutators run `validate` after acquiring their cart_id lock, so a hold read
 * here cannot be placed before the mutation ends. B2C carts are never held. Medusa
 * accepts one handler per hook: these are the only consumers in this repository. */
const purchaseGuard = async (
  { cart }: { cart?: { id?: string; metadata?: Record<string, any> | null } },
  { container }: { container: MedusaContainer },
) => {
  await assertNativeCartMutable(container, cart);
  return new StepResponse();
};

addToCartWorkflow.hooks.validate(purchaseGuard);
updateCartWorkflow.hooks.validate(purchaseGuard);
updateLineItemInCartWorkflow.hooks.validate(purchaseGuard);
addShippingMethodToCartWorkflow.hooks.validate(purchaseGuard);
updateCartPromotionsWorkflow.hooks.validate(purchaseGuard);
// No validate hook here: this one runs after the cart_id lock, before tax lines are
// written. Its fetched cart has no metadata, so the CartContext binding decides.
// Returning no value keeps the native tax context (`additional_context` stays unset).
updateTaxLinesWorkflow.hooks.setTaxLineContext(
  async ({ cart }: { cart: { id: string } }, { container }) => {
    await assertNativeCartMutable(container, { id: cart.id });
    return new StepResponse(undefined);
  },
);
