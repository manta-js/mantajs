import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk";
import { ContainerRegistrationKeys } from "@medusajs/framework/utils";
import { guardCompanyCartMutation } from "../lib/cart-hold";
import { cartPricingHook } from "../lib/commercial-hooks";
import type { CompanyCartInput } from "./company-cart-mutations";

const b2bCompanyCartWriteGuardStep = createStep(
  "b2b-company-cart-write-guard",
  async (input: CompanyCartInput, { container }) => {
    await guardCompanyCartMutation(container, input);
    const { data } = await container
      .resolve(ContainerRegistrationKeys.QUERY)
      .graph(
        {
          entity: "cart",
          filters: { id: input.cart_id },
          fields: [
            "*",
            "items.*",
            "customer.*",
            "customer.groups.*",
            "region.*",
            "region.countries.*",
            "shipping_address.*",
            "billing_address.*",
          ],
        },
        { throwIfKeyNotFound: true },
      );
    return new StepResponse(data[0] as any);
  },
);

const b2bCompanyCartWritePricingContextStep = createStep(
  "b2b-company-cart-write-pricing-context",
  async (cart: any, { container }) => cartPricingHook({ cart }, { container }),
);

export {
  b2bCompanyCartWriteGuardStep as companyCartWriteGuardStep,
  b2bCompanyCartWritePricingContextStep as companyCartWritePricingStep,
};
