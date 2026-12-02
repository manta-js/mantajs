import type { B2BExtension, B2BExtensionContext } from "@mantajs/core/extensions";

/** Commercial attribute usable in price-list and promotion rules: `acme_tier`. */
export type CustomerTierOptions = {
  tierFor: (
    companyId: string,
    context: B2BExtensionContext,
  ) => string | null | Promise<string | null>;
};

export function customerTierExtension(options: CustomerTierOptions): B2BExtension {
  return {
    id: "acme.customer-tier",
    order: 20,
    commercial_keys: ["acme_tier"],
    async commercialContext(input, context) {
      // Same input on the price and promotion paths. A personal (B2C) context has
      // company_id null: it never receives a Company tier.
      if (input.commerce_type !== "b2b" || !input.company_id) return undefined;
      const tier = await options.tierFor(input.company_id, context);
      return tier ? { acme_tier: tier } : undefined;
    },
    // A second refusal point: self-service registration in a blocked currency.
    validateRegistration(input) {
      if (input.company.currency_code.toLowerCase() === "xxx")
        throw new Error("Registrations in this currency are not accepted");
    },
  };
}
