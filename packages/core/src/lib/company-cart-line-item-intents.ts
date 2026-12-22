import { storeCompanyId } from "../extensions/store-company";
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { body } from "./admin";
import { requireCart } from "./context";
import { guardCompanyCartMutation } from "./cart-hold";
import { cartLineItemIntentBody, CartLineItemIntentError, executeCartLineItemIntent, normalizeCartLineIntentItems } from "./cart-line-item-intents";
import { companyCartLineItemIntentWorkflowId } from "../workflows/company-cart-line-item-intents";

export async function addCompanyCartLineItemIntent(req: MedusaRequest, res: MedusaResponse) {
  res.setHeader("Cache-Control", "private, no-store");
  const identity = (req as any).auth_context;
  if (identity?.actor_type !== "customer" || !identity.actor_id) throw new MedusaError(MedusaError.Types.UNAUTHORIZED, "Customer authentication is required");
  const customerId: string = identity.actor_id, companyId = storeCompanyId(req), cartId = req.params.cart_id;
  const cart = await requireCart(req.scope, companyId, cartId, customerId);
  const channels: string[] | undefined = (req as any).publishable_key_context?.sales_channel_ids;
  if (!channels?.length || !channels.includes(cart.sales_channel_id)) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Sales channel not available");
  const input = body(cartLineItemIntentBody, req);
  // This is an optimistic preflight, including on cached replies. A new write
  // repeats the same checks inside the existing child's native Cart lock.
  await guardCompanyCartMutation(req.scope, { company_id: companyId, customer_id: customerId, cart_id: cartId });
  try {
    const intent = await executeCartLineItemIntent(req.scope, companyCartLineItemIntentWorkflowId, {
      schema_version: 1, intent_id: input.intent_id, cart_id: cartId, actor_id: customerId,
      scope: { type: "company", company_id: companyId }, items: normalizeCartLineIntentItems(input.items),
    });
    if (intent.status === "pending") return res.status(202).json(intent);
    // Re-read current membership before returning an already-applied result.
    return res.status(200).json({ ...intent, cart: await requireCart(req.scope, companyId, cartId, customerId) });
  } catch (error) {
    if (error instanceof CartLineItemIntentError) return res.status(error.status).json({ type: error.code, message: error.message });
    throw error;
  }
}
