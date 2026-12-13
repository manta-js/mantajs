import { createWorkflow, transform, WorkflowResponse } from "@medusajs/framework/workflows-sdk";
import { MedusaError } from "@medusajs/framework/utils";
import type { CartLineItemIntentInput } from "../lib/cart-line-item-intents";
import { addCompanyCartLineItemsWorkflow } from "./company-add-line-item";

export const companyCartLineItemIntentWorkflowId = "manta-company-cart-line-item-intent-v1";
export const companyCartLineItemIntentWorkflow = createWorkflow(
  { name: companyCartLineItemIntentWorkflowId, store: true, idempotent: true, retentionTime: 86400 },
  (input: CartLineItemIntentInput) => {
    const mutation = transform(input, value => {
      if (value.scope.type !== "company") throw new MedusaError(MedusaError.Types.INVALID_DATA, "A Company purchase context is required");
      return { company_id: value.scope.company_id, customer_id: value.actor_id, cart_id: value.cart_id, items: value.items };
    });
    // The existing child owns the native Cart lock, current Buyer checks,
    // Company pricing, purchase rules, inventory and mutation guards.
    addCompanyCartLineItemsWorkflow.runAsStep({ input: mutation });
    return new WorkflowResponse({ cart_id: input.cart_id });
  },
);
