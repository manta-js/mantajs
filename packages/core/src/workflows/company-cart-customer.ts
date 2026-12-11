import { recordCartActionStep } from "./cart-action-audit";
import { refreshCompanyCartWorkflow } from "./company-cart-refresh";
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
  updateCartsStep,
  emitEventStep,
} from "@medusajs/medusa/core-flows";
import { CartWorkflowEvents, MedusaError } from "@medusajs/framework/utils";
import { requireCart } from "../lib/context";
import { assertCartPurchasable } from "../lib/cart-hold";

type Input = { company_id: string; cart_id: string; customer_id: string };
const b2bPrepareCartCustomer = createStep(
  "b2b-prepare-cart-customer",
  async (input: Input, { container }) => {
    const cart = await requireCart(
      container,
      input.company_id,
      input.cart_id,
      input.customer_id,
    );
    if (cart.completed_at)
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Completed carts cannot change contact",
      );
    await assertCartPurchasable(container, cart.id);
    return new StepResponse({
      id: cart.id,
      customer_id: input.customer_id,
      email: cart.email,
    });
  },
);

/** Native transfer replaces email with the new Customer's email. Company carts
 * keep their explicit transaction contact when a colleague takes over. */
const b2bAttachCartCustomerWorkflow = createWorkflow(
  "b2b-attach-cart-customer",
  (input: Input) => {
    acquireLockStep({ key: input.cart_id, timeout: 2, ttl: 30 });
    const contact = b2bPrepareCartCustomer(input);
    const updated = updateCartsStep(transform(contact, (contact) => [contact]));
    const refreshed = refreshCompanyCartWorkflow.runAsStep({
      input: transform({ input, updated }, ({ input }) => ({
        cart_id: input.cart_id,
        company_id: input.company_id,
        customer_id: input.customer_id,
        force_refresh: true,
      })),
    });
    emitEventStep({
      eventName: CartWorkflowEvents.CUSTOMER_TRANSFERRED,
      data: transform({ contact, refreshed }, ({ contact }) => ({
        id: contact.id,
        customer_id: contact.customer_id,
      })),
    });
    const activity = recordCartActionStep(transform({ input, refreshed }, ({ input }) => ({ ...input, action: "customer_attached" as const,  })));
    releaseLockStep({
      key: transform({ activity, input, refreshed }, ({ input }) => input.cart_id),
    });
    return new WorkflowResponse(refreshed);
  },
);

export { b2bAttachCartCustomerWorkflow as attachCompanyCartCustomerWorkflow };
