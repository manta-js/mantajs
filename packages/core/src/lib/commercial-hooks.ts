import { StepResponse } from "@medusajs/framework/workflows-sdk";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import {
  core,
  requireCompany,
  pricingContext,
  fail,
  getCart,
} from "./context";
import {
  getCompanyCommercialContext,
  withoutPersonalGroups,
  resolveOrderCommercialContext,
  companyPromotionContext,
} from "./commercial-context";
import { commercialAttributes, extensionRegistry } from "./extension-runtime";

/** Native price/promotion hook handlers. Registration lives in workflows/hooks.
 * Each handler asks the extension registry exactly once, with the Core context
 * computed before any promotion-specific pruning, so price and promotion see the
 * same input. Core keys are spread last: extensions cannot declare them anyway. */

async function enrich(
  container: any,
  target: "pricing" | "promotion",
  context: Record<string, any>,
  customerHint?: { id?: string | null } | null,
  finalize: (context: Record<string, any>) => Record<string, any> = (c) => c,
) {
  const attributes = await commercialAttributes(
    container,
    target,
    context,
    customerHint,
  );
  const result = finalize(context);
  return Object.keys(attributes).length ? { ...attributes, ...result } : result;
}

export const cartPricingHook = async (data: any, { container }: any) => {
  const customer = data.customerData?.customer ?? data.cart?.customer;
  const context = await pricingContext(
    container,
    data.cart?.id ?? data.cart_id,
    data.additional_data?.b2b ??
      (data.additional_data?.b2b_proposition
        ? {
            company_id: data.additional_data.b2b_proposition.company_id,
            origin: "admin",
            sales_channel_id:
              data.additional_data.b2b_proposition.sales_channel_id,
          }
        : undefined),
    customer,
  );
  return new StepResponse({
    ...(await enrich(container, "pricing", context, customer)),
    ...(data.salesChannel?.id
      ? { sales_channel_id: data.salesChannel.id }
      : {}),
  });
};

export const cartPromotionHook = async ({ cart }: any, { container }: any) => {
  const bindings = await core(container).listCartContexts({
    cart_id: cart.id,
  });
  const binding = bindings[0] as { company_id: string } | undefined;
  const initial: any = binding ? undefined : cart.metadata?.b2b_context;
  // Native createCart computes promotions before its cartCreated hook attaches the context.
  if (initial)
    await requireCompany(container, initial.company_id, initial.customer_id);
  const companyId = binding?.company_id ?? initial?.company_id;
  if (!companyId)
    return new StepResponse(
      await enrich(container, "promotion", { commerce_type: "b2c" }, cart.customer),
    );
  return new StepResponse(
    await enrich(
      container,
      "promotion",
      {
        ...(await getCompanyCommercialContext(container, companyId)),
        customer: withoutPersonalGroups(cart.customer),
      },
      cart.customer,
      companyPromotionContext,
    ),
  );
};

// Native createOrder uses the draft adjustment engine before its orderCreated attribution hook.
export const orderPromotionHook = async ({ order }: any, { container }: any) => {
  const [binding] = await core(container).listOrderContexts({
    order_id: order.id,
  });
  const {
    data: [stored],
  } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "order",
    fields: [
      "id",
      "metadata",
      "currency_code",
      "customer.*",
      "customer.groups.*",
    ],
    filters: { id: order.id },
  });
  const companyId =
    binding?.company_id ?? stored?.metadata?.b2b_context?.company_id;
  if (!companyId)
    return new StepResponse(
      await enrich(
        container,
        "promotion",
        { commerce_type: "b2c" },
        stored?.customer,
      ),
    );
  if (!binding) {
    const company = await core(container).retrieveCompany(companyId);
    if (
      company.status !== "active" ||
      company.currency_code !== stored.currency_code
    )
      fail("Company is not available for this order");
  }
  return new StepResponse(
    await enrich(
      container,
      "promotion",
      {
        ...(await getCompanyCommercialContext(container, companyId)),
        customer: withoutPersonalGroups(stored.customer),
      },
      stored.customer,
      companyPromotionContext,
    ),
  );
};

export const orderPricingHook = async (data: any, { container }: any) => {
  const { context, customer } = await resolveOrderCommercialContext(
    container,
    data.order?.id ??
      data.order_id ??
      data.input?.order_id ??
      data.order_change?.order_id ??
      data.order_return?.order_id ??
      data.order_exchange?.order_id ??
      data.order_claim?.order_id,
    data.customerData?.customer ?? data.order?.customer,
  );
  return new StepResponse(
    await enrich(container, "pricing", context, customer),
  );
};

export const shippingListPricingHook = async (
  { cart }: any,
  { container }: any,
) =>
  new StepResponse(
    await enrich(
      container,
      "pricing",
      await pricingContext(container, cart.id, undefined, cart.customer),
      cart.customer,
    ),
  );

export const shippingCalculatedPricingHook = async (
  { input }: any,
  { container }: any,
) => {
  const context: Record<string, any> = await pricingContext(
    container,
    input.cart_id,
  );
  // Personal contexts carry no Customer; read it only when a contributor needs it.
  const hint =
    input.cart_id &&
    !context.customer &&
    extensionRegistry(container)?.has("commercialContext")
      ? { id: (await getCart(container, input.cart_id))?.customer_id }
      : undefined;
  return new StepResponse(await enrich(container, "pricing", context, hint));
};
