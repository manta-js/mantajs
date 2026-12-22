import { MedusaError } from "@medusajs/framework/utils";
export type NegotiationOrigin = "customer" | "merchant";
type Scope = { resolve: (name: string) => unknown };

// Both origins remain readable when new requests are disabled.
export function negotiationFeatures(scope: Scope) {
  if (!scope.resolve("b2b_proposition_management"))
    throw new MedusaError(
      MedusaError.Types.UNEXPECTED_STATE,
      "Sales Proposals unavailable",
    );
  return { customer: true, merchant: true };
}
export function assertNegotiationOrigin(
  scope: Scope,
  origin: NegotiationOrigin,
) {
  if (negotiationFeatures(scope)[origin] !== true)
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      "Unknown sales proposal origin",
    );
}
