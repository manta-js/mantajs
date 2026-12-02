import { MedusaError } from "@medusajs/framework/utils";

export function ownOrderContextFilters(companyId: string, customerId: string) {
  return { company_id: companyId, customer_id: customerId };
}
export function ownOrderQuery(query: Record<string, any>) {
  const { customer_id: _customer, id: _id, ...selection } = query;
  return selection;
}
/** 'Own' means the Customer initiator retained in OrderContext, not the placing actor. */
export function assertOwnOrder(
  context: { customer_id: string | null } | undefined,
  customerId?: string,
) {
  if (!customerId)
    throw new MedusaError(
      MedusaError.Types.UNAUTHORIZED,
      "Sign in to view your own orders",
    );
  if (!context || context.customer_id !== customerId)
    throw new MedusaError(
      MedusaError.Types.FORBIDDEN,
      "Only your own orders are available here",
    );
}
