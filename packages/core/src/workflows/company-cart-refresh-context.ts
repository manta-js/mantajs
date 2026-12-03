import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk";
import {
  ContainerRegistrationKeys,
  MedusaError,
} from "@medusajs/framework/utils";
import { pricingContext, fail } from "../lib/context";
import {
  assertCartPurchasable,
  guardCompanyCartMutation,
} from "../lib/cart-hold";

/** Low-level composition also supports trusted backend parents. Generic workflow
 * HTTP access is blocked; cart_id-only calls do not infer a historical Buyer. */
export type CompanyCartRefreshIdentity = {
  cart_id: string;
  company_id?: string;
  customer_id?: string;
};
const companyCartRefreshFields = [
  "id",
  "email",
  "currency_code",
  "customer_id",
  "quantity",
  "subtotal",
  "original_item_total",
  "item_total",
  "locale",
  "total",
  "raw_total",
  "original_item_subtotal",
  "item_subtotal",
  "shipping_subtotal",
  "region_id",
  "metadata",
  "completed_at",
  "sales_channel_id",
  "region.*",
  "items.*",
  "items.product.id",
  "items.product.is_giftcard",
  "items.product.collection_id",
  "items.product.categories.id",
  "items.product.tags.id",
  "items.product.type_id",
  "items.product.weight",
  "items.variant.id",
  "items.variant.product.id",
  "items.variant.product.shipping_profile.id",
  "items.variant.weight",
  "items.variant.length",
  "items.variant.height",
  "items.variant.width",
  "items.variant.material",
  "items.adjustments.*",
  "items.tax_lines.*",
  "shipping_address.*",
  "billing_address.*",
  "shipping_methods.*",
  "shipping_methods.adjustments.*",
  "shipping_methods.tax_lines.*",
  "shipping_methods.shipping_option.shipping_option_type_id",
  "shipping_methods.shipping_option.shipping_profile_id",
  "customer.*",
  "customer.groups.*",
  "promotions.id",
  "promotions.code",
  "payment_collection.id",
  "payment_collection.raw_amount",
  "payment_collection.amount",
  "payment_collection.currency_code",
  "payment_collection.payment_sessions.id",
];
const b2bReadCompanyCartRefreshStep = createStep(
  "b2b-read-company-cart-refresh",
  async (input: CompanyCartRefreshIdentity, { container }) => {
    const { data } = await container
      .resolve(ContainerRegistrationKeys.QUERY)
      .graph(
        {
          entity: "cart",
          filters: { id: input.cart_id },
          fields: companyCartRefreshFields,
        },
        { throwIfKeyNotFound: true },
      );
    const cart = data[0] as any;
    if (cart.completed_at)
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Completed carts cannot be modified",
      );
    const context = await pricingContext(
      container,
      cart.id,
      undefined,
      cart.customer,
    );
    if (
      context.commerce_type !== "b2b" ||
      !("company_id" in context) ||
      (input.company_id && context.company_id !== input.company_id)
    )
      fail("Company cart attribution is required");
    return new StepResponse({ cart, context });
  },
);
const b2bGuardCompanyCartRefreshStep = createStep(
  "b2b-guard-company-cart-refresh",
  async (input: CompanyCartRefreshIdentity, { container }) => {
    if (input.company_id && input.customer_id)
      await guardCompanyCartMutation(container, {
        ...input,
        company_id: input.company_id,
        customer_id: input.customer_id,
      });
    else await assertCartPurchasable(container, input.cart_id);
    return new StepResponse(input);
  },
);

export {
  b2bReadCompanyCartRefreshStep as readCompanyCartRefreshStep,
  b2bGuardCompanyCartRefreshStep as guardCompanyCartRefreshStep,
};
