import { createStep, createWorkflow, StepResponse, WorkflowResponse } from "@medusajs/framework/workflows-sdk";
import { MedusaError } from "@medusajs/framework/utils";
import type { CartLineItemIntentInput } from "../lib/cart-line-item-intents";
import { addCompanyCartLineItemsWorkflow } from "./company-add-line-item";

const validateCompanyCartLineItemIntentStep = createStep(
  "manta-validate-company-cart-line-item-intent",
  async (input: CartLineItemIntentInput) => {
    if (input.scope.type !== "company")
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "A Company purchase context is required");
    return new StepResponse({ company_id: input.scope.company_id, customer_id: input.actor_id, cart_id: input.cart_id, items: input.items });
  },
);

export const companyCartLineItemIntentWorkflowId = "manta-company-cart-line-item-intent-v1";
export const companyCartLineItemIntentWorkflow = createWorkflow(
  { name: companyCartLineItemIntentWorkflowId, store: true, idempotent: true, retentionTime: 86400 },
  (input: CartLineItemIntentInput) => {
    const mutation = validateCompanyCartLineItemIntentStep(input);
    // The existing child owns the native Cart lock, current Buyer checks,
    // Company pricing, purchase rules, inventory and mutation guards.
    addCompanyCartLineItemsWorkflow.runAsStep({ input: mutation });
    return new WorkflowResponse({ cart_id: input.cart_id });
  },
);
