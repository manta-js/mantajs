import {
  buyerSegment,
  retrieveCustomer,
  updateCustomer,
} from "../../../../../lib/scoped-customer-routes";

/** Native customer handlers; guardBuyerResource limits this prefix to linked
 * customers. Expanded orders are Company orders. */
export const GET = retrieveCustomer(buyerSegment);
export const POST = updateCustomer(buyerSegment);
