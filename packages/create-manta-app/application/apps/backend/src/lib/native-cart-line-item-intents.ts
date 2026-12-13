import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { refetchCart } from "@medusajs/medusa/api/store/carts/helpers"
import { defaultStoreCartFields } from "@medusajs/medusa/api/store/carts/query-config"
import { cartLineItemIntentBody, CartLineItemIntentError, executeCartLineItemIntent, normalizeCartLineIntentItems } from "./cart-line-item-intents"
import { nativeCartLineItemIntentWorkflowId } from "../workflows/cart-line-item-intents"

export async function addNativeCartLineItemIntent(req: MedusaRequest, res: MedusaResponse) {
  res.setHeader("Cache-Control", "private, no-store")
  const parsed = cartLineItemIntentBody.safeParse(req.body)
  if (!parsed.success) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Provide a UUID intent and between 1 and 100 variant quantities")
  const identity = (req as any).auth_context
  if (identity?.actor_id && identity.actor_type !== "customer") throw new MedusaError(MedusaError.Types.UNAUTHORIZED, "A Customer identity or guest Cart is required")
  const cartId = req.params.id, query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data: [cart] } = await query.graph({ entity: "cart", fields: ["id", "sales_channel_id", "metadata", "completed_at"], filters: { id: cartId } })
  if (!cart) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Cart not found")
  const channels: string[] | undefined = (req as any).publishable_key_context?.sales_channel_ids
  if (!cart.sales_channel_id || !channels?.length || !channels.includes(cart.sales_channel_id)) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Sales channel not available")
  // Core's nativeGuard also enforces this for mixed deployments. This optional
  // public-service check keeps the new route closed regardless of route order.
  const core: any = req.scope.hasRegistration("b2b_core") ? req.scope.resolve("b2b_core") : null
  const bindings = core ? await core.listCartContexts({ cart_id: cartId }) : []
  if (bindings.length || cart.metadata?.b2b_context) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Use the company-scoped cart API")
  if (cart.completed_at) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Completed carts cannot be modified")
  try {
    const intent = await executeCartLineItemIntent(req.scope, nativeCartLineItemIntentWorkflowId, {
      schema_version: 1, intent_id: parsed.data.intent_id, cart_id: cartId, actor_id: identity?.actor_id ?? "guest",
      scope: { type: "personal" }, items: normalizeCartLineIntentItems(parsed.data.items),
    })
    if (intent.status === "pending") return res.status(202).json(intent)
    return res.status(200).json({ ...intent, cart: await refetchCart(cartId, req.scope, defaultStoreCartFields) })
  } catch (error) {
    if (error instanceof CartLineItemIntentError) return res.status(error.status).json({ type: error.code, message: error.message })
    throw error
  }
}
