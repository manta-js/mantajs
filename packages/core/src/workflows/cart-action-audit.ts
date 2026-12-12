import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk";
import { persistCartAction, type CartActionInput } from "../lib/cart-action-audit";
import { core } from "../lib/context";
/** Depend on the final mutation result and run before releasing its cart lock.
 * Compensation removes the event if a later workflow step rolls back. New HTTP
 * requests are new actions; only the same workflow step identity deduplicates. */
export const recordCartActionStep = createStep("b2b-record-cart-action", async (input: CartActionInput, context) => {
  const id = await persistCartAction(context.container, input, context.idempotencyKey);
  return new StepResponse(id, id);
}, async (id, { container }) => { if (id) await core(container).deleteCartActivities(id); });
