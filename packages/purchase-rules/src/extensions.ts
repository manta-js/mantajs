import type { B2BExtension } from "@mantajs/core/extensions";
import { MedusaError } from "@medusajs/framework/utils";
import { evaluateCartMinimum } from "./lib/runtime";
export function purchaseRulesExtension(): B2BExtension {
  return {
    id: "purchase-rules.minimum",
    validatePurchase: async (input, { container }) => {
      if (input.operation !== "cart.complete" || input.commerce_type !== "b2b")
        return;
      if (!input.cart_id || !input.company_id)
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          "Cart and Company are required",
        );
      const result = await evaluateCartMinimum(
        container,
        input.cart_id,
        input.company_id,
      );
      if (!result.allowed)
        throw new MedusaError(
          MedusaError.Types.NOT_ALLOWED,
          `Minimum merchandise amount is ${result.minimum_amount} ${result.currency_code}; missing ${result.missing_amount}`,
          "purchase_minimum_not_met",
        );
    },
  };
}
