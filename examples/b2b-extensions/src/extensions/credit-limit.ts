import type {
  B2BExtension,
  B2BExtensionContext,
  B2BPurchaseInput,
} from "@mantajs/core/extensions";

/** Local policy: refuse a Company purchase above that Company's credit limit. */
export type CreditLimitOptions = {
  /** Limit in the purchase currency, or null when the Company has no limit. */
  limitFor: (
    companyId: string,
    context: B2BExtensionContext,
  ) => number | null | Promise<number | null>;
};

/** Checkout gives the computed total; backend creation only gives line prices. */
export function purchaseAmount(input: B2BPurchaseInput): number | null {
  if (input.total !== null) return input.total;
  let sum = 0;
  for (const item of input.items) {
    if (item.unit_price === null) return null;
    sum += item.unit_price * item.quantity;
  }
  return sum;
}

export function creditLimitExtension(options: CreditLimitOptions): B2BExtension {
  return {
    id: "acme.credit-limit",
    order: 10,
    async validatePurchase(input, context) {
      // Personal (B2C) purchases are not Company credit.
      if (input.commerce_type !== "b2b" || !input.company_id) return;
      const limit = await options.limitFor(input.company_id, context);
      if (limit === null) return;
      const amount = purchaseAmount(input);
      // Unknown amount (native prices resolved later): this example lets Core decide.
      if (amount !== null && amount > limit)
        throw new Error(
          `Credit limit of ${limit} ${input.currency_code ?? ""} exceeded`.trim(),
        );
      // Nothing is returned: an extension can refuse, never grant.
    },
  };
}
