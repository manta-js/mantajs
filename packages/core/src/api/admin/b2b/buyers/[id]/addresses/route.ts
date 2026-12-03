import {
  buyerSegment,
  createCustomerAddress,
} from "../../../../../../lib/scoped-customer-routes";

/** Native handlers; guardBuyerResource limits this prefix to linked customers. */
export { GET } from "@medusajs/medusa/api/admin/customers/[id]/addresses/route";
export const POST = createCustomerAddress(buyerSegment);
