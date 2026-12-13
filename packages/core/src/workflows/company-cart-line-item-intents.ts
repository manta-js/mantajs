import { createStep, createWorkflow, StepResponse, transform, WorkflowResponse } from "@medusajs/framework/workflows-sdk";
import { acquireLockStep, releaseLockStep } from "@medusajs/medusa/core-flows";
import { MedusaError } from "@medusajs/framework/utils";
import type { CartLineItemIntentInput } from "../lib/cart-line-item-intents";
import { addCompanyCartLineItemsWorkflow } from "./company-add-line-item";

const validateCompanyCartLineItemIntentStep = createStep(
  "validate-company-cart-line-item-intent",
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
    acquireLockStep({ key: input.cart_id, timeout: 2, ttl: 30 });
    const mutation = validateCompanyCartLineItemIntentStep(input);
    // Native lock steps are skipped in sub-workflows. The parent owns the raw
    // Cart lock while the child rechecks Buyer, pricing, policies and inventory.
    const changed = addCompanyCartLineItemsWorkflow.runAsStep({ input: mutation });
    releaseLockStep({ key: transform({ input, changed }, ({ input }) => input.cart_id) });
    return new WorkflowResponse({ cart_id: input.cart_id });
  },
);
