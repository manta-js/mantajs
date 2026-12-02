import { MedusaError } from "@medusajs/framework/utils";

/** This predicate applies to CartContext, whose Customer is the immutable creator. */
export const privateCartFilters = (customerId: string) => ({
  customer_id: customerId,
});
export function assertPrivateCart(
  context: { customer_id: string } | undefined,
  customerId?: string,
) {
  if (!customerId)
    throw new MedusaError(
      MedusaError.Types.UNAUTHORIZED,
      "Sign in to use a private cart",
    );
  if (!context || context.customer_id !== customerId)
    throw new MedusaError(
      MedusaError.Types.FORBIDDEN,
      "This private cart belongs to another buyer",
    );
}
