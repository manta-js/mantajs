import type { DraftPlacementExtension } from "@mantajs/core/negotiation";
import { validateDraftPurchaseRules } from "./lib/draft-placement";
import type { MedusaContainer } from "@medusajs/framework/types";
import { purchaseRulesEnabled, setPurchaseRulesEnabled } from "./lib/settings";
import type { B2BExtension } from "@mantajs/core/extensions";
import { MedusaError } from "@medusajs/framework/utils";
import { evaluateCartMinimum } from "./lib/runtime";
import { validateCartQuantities, type QuantityItem } from "./lib/lists-runtime";
export {
  validateCartQuantities,
  evaluateQuantities,
  effectiveQuantity,
} from "./lib/lists-runtime";
export { resolveRule } from "./lib/rule-lists";
export function purchaseRulesExtension(): B2BExtension & DraftPlacementExtension {
  const extension: B2BExtension & DraftPlacementExtension & {
    feature: {
      key: string;
      label: string;
      isEnabled: (ctx: { container: MedusaContainer }) => Promise<boolean>;
      setEnabled: (
        enabled: boolean,
        ctx: { container: MedusaContainer },
      ) => Promise<void>;
    };
  } = {
    id: "purchase-rules.minimum",
    feature: {
      key: "purchase-rules",
      label: "Purchase rules",
      isEnabled: ({ container }) => purchaseRulesEnabled(container),
      setEnabled: (enabled, { container }) =>
        setPurchaseRulesEnabled(enabled, container),
    },
    validateDraftPlacement: (input, { container }) => validateDraftPurchaseRules(container, input),
    prepareDraftPlacement: async (input, { container }) => { await validateDraftPurchaseRules(container, input); return undefined; },
    completeDraftPlacement: async () => {},
    compensateDraftPlacement: async () => {},
    validatePurchase: async (input, { container }) => {
      if (input.commerce_type !== "b2b") return;
      if (!(await purchaseRulesEnabled(container))) return;
      if (!input.company_id)
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          "Company is required",
        );
      // Core launch contract extends operation without requiring a second Core copy.
      const mutation = input as unknown as {
        operation: string;
        proposed_items?: readonly QuantityItem[];
      };
      if (mutation.operation === "cart.items.update") {
        if (!mutation.proposed_items)
          throw new MedusaError(
            MedusaError.Types.INVALID_DATA,
            "Resulting cart items are required",
          );
        await validateCartQuantities(container, input.company_id, input.items);
        return;
      }
      await validateCartQuantities(container, input.company_id, input.items);
      if (input.operation !== "cart.complete") return;
      if (!input.cart_id)
        throw new MedusaError(
          MedusaError.Types.INVALID_DATA,
          "Cart is required",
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
  return extension;
}
