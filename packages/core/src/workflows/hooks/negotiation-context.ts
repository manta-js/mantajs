import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { StepResponse } from "@medusajs/framework/workflows-sdk";
import {
  fetchShippingOptionForDraftOrderWorkflow,
  refreshPendingDraftOrderShippingMethodsWorkflow,
  refreshConfirmedDraftOrderShippingMethodsWorkflow,
  updateOrderTaxLinesWorkflow,
} from "@medusajs/medusa/core-flows";
async function context(container: any, id?: string) {
  if (!id) return undefined;
  const { data } = await container
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({ entity: "order", fields: ["id", "metadata"], filters: { id } });
  return data[0]?.metadata?.b2b_context;
}
updateOrderTaxLinesWorkflow.hooks.setTaxLineContext(
  async ({ order }: any, { container }: any) => {
    const ctx = await context(container, order?.id);
    return new StepResponse(ctx ? { company_id: ctx.company_id } : {});
  },
);

async function shippingContext({ input }: any, { container }: any) {
  const { data } = await container
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({
      entity: "order",
      fields: ["id", "metadata"],
      filters: { id: input.order_id },
    });
  const pin = data[0]?.metadata?.b2b_shipping_pin;
  return new StepResponse(pin ? { weight_shipping_pin: pin } : {});
}
fetchShippingOptionForDraftOrderWorkflow.hooks.setCalculatedShippingPricingContext(
  shippingContext,
);
refreshPendingDraftOrderShippingMethodsWorkflow.hooks.setCalculatedShippingPricingContext(
  shippingContext,
);
refreshConfirmedDraftOrderShippingMethodsWorkflow.hooks.setCalculatedShippingPricingContext(
  shippingContext,
);
