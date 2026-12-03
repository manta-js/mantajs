import {
  buyerSegment,
  deleteCustomerAddress,
  updateCustomerAddress,
} from "../../../../../../../lib/scoped-customer-routes";

/** Native handlers; guardBuyerResource limits this prefix to linked customers. */
export { GET } from "@medusajs/medusa/api/admin/customers/[id]/addresses/[address_id]/route";
export const POST = updateCustomerAddress(buyerSegment);
export const DELETE = deleteCustomerAddress(buyerSegment);
