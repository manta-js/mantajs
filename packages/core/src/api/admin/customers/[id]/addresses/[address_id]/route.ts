import {
  deleteCustomerAddress,
  nativeCustomerSegment,
  updateCustomerAddress,
} from "../../../../../../lib/scoped-customer-routes";

/** Native address detail. */
export { GET } from "@medusajs/medusa/api/admin/customers/[id]/addresses/[address_id]/route";

/** Native writes; the returned customer expands personal orders only. */
export const POST = updateCustomerAddress(nativeCustomerSegment);
export const DELETE = deleteCustomerAddress(nativeCustomerSegment);
