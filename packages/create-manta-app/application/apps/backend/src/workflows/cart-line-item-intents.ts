import { createWorkflow, transform, WorkflowResponse } from "@medusajs/framework/workflows-sdk"
import { acquireLockStep, addToCartWorkflow, releaseLockStep } from "@medusajs/medusa/core-flows"
import type { CartLineItemIntentInput } from "../lib/cart-line-item-intents"

export const nativeCartLineItemIntentWorkflowId = "manta-native-cart-line-item-intent-v1"
export const nativeCartLineItemIntentWorkflow = createWorkflow(
  { name: nativeCartLineItemIntentWorkflowId, store: true, idempotent: true, retentionTime: 86400 },
  (input: CartLineItemIntentInput) => {
    // The native child skips its nested lock steps, so this parent holds the
    // raw Cart lock across the complete read/add/refresh sequence.
    acquireLockStep({ key: input.cart_id, timeout: 2, ttl: 30 })
    const changed = addToCartWorkflow.runAsStep({ input: transform(input, value => ({ cart_id: value.cart_id, items: value.items })) })
    releaseLockStep({ key: transform({ input, changed }, ({ input }) => input.cart_id) })
    return new WorkflowResponse({ cart_id: input.cart_id })
  }
)
