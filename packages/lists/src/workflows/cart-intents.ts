import { createStep, createWorkflow, StepResponse, WorkflowResponse, transform, when } from "@medusajs/framework/workflows-sdk";
import { acquireLockStep, releaseLockStep } from "@medusajs/medusa/core-flows";
import { addCompanyCartLineItemsWorkflow } from "@mantajs/core/workflows";
import { authorizeListCartIntent, listCartIntentWorkflowId, type ListCartIntentInput } from "../lib/cart-intents";
import { addPersonalListToCartWorkflow } from "./personal-cart";

const authorize = createStep("lists-authorize-cart-intent", async (input: ListCartIntentInput, { container }) => {
  await authorizeListCartIntent(container, input);
  return new StepResponse(input);
});
export const listCartIntentWorkflow = createWorkflow(
  { name: listCartIntentWorkflowId, store: true, idempotent: true, retentionTime: 86400 },
  (input: ListCartIntentInput) => {
    acquireLockStep({ key: input.cart_id, timeout: 2, ttl: 30 });
    const authorized = authorize(input);
    // Native nested lock steps are skipped: the parent holds the same raw Cart
    // lock across source authorization, native pricing/inventory and compensation.
    const company = when("lists-company-intent", authorized, value => value.scope.type === "company").then(() =>
      addCompanyCartLineItemsWorkflow.runAsStep({ input: transform(authorized, value => ({ company_id: value.scope.type === "company" ? value.scope.company_id : "", customer_id: value.actor_id, cart_id: value.cart_id, items: value.items })) }));
    const personal = when("lists-personal-intent", authorized, value => value.scope.type === "personal").then(() =>
      addPersonalListToCartWorkflow.runAsStep({ input: transform(authorized, value => ({ customer_id: value.actor_id, cart_id: value.cart_id, sales_channel_ids: value.sales_channel_ids, items: value.items })) }));
    releaseLockStep({ key: transform({ input, company, personal }, ({ input }) => input.cart_id) });
    return new WorkflowResponse({ cart_id: input.cart_id });
  },
);
