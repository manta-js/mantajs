import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
  transform,
} from "@medusajs/framework/workflows-sdk";
import {
  acquireLockStep,
  releaseLockStep,
  addToCartWorkflow,
} from "@medusajs/medusa/core-flows";
import { MedusaError, Modules } from "@medusajs/framework/utils";
import { core, getCart } from "@mantajs/core/lib/context";

type Input = {
  cart_id: string;
  customer_id: string;
  sales_channel_ids: string[];
  items: { variant_id: string; quantity: number }[];
};
const authorizePersonalCart = createStep(
  "lists-authorize-personal-cart",
  async (input: Input, { container }) => {
    // Re-read every destination constraint inside the same lock as the native write.
    await container.resolve(Modules.CUSTOMER).retrieveCustomer(input.customer_id);
    const cart = await getCart(container, input.cart_id);
    const bindings = await core(container).listCartContexts({ cart_id: cart.id });
    if (
      cart.customer_id !== input.customer_id ||
      bindings.length ||
      cart.metadata?.b2b_context ||
      cart.completed_at ||
      !cart.sales_channel_id ||
      !input.sales_channel_ids.includes(cart.sales_channel_id)
    ) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "Select an active personal cart owned by this Customer in the current sales channel",
      );
    }
    return new StepResponse({ cart_id: cart.id, items: input.items });
  },
);
/** The native nested workflow skips its own lock; our lock spans authorization,
 * pricing, inventory checks, the complete batch and compensation on failure. */
export const addPersonalListToCartWorkflow = createWorkflow(
  "lists-add-personal-to-cart",
  (input: Input) => {
    acquireLockStep({ key: input.cart_id, timeout: 2, ttl: 30 });
    const authorized = authorizePersonalCart(input);
    const added = addToCartWorkflow.runAsStep({ input: authorized });
    releaseLockStep({
      key: transform({ input, added }, ({ input }) => input.cart_id),
    });
    return new WorkflowResponse(added);
  },
);
