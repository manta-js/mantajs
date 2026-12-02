import {
  nativeCustomerSegment,
  retrieveCustomer,
  updateCustomer,
} from "../../../../lib/scoped-customer-routes";

/** Native B2C customer; expanded orders are personal orders. */
export const GET = retrieveCustomer(nativeCustomerSegment);
export const POST = updateCustomer(nativeCustomerSegment);

/** Native handler. */
export { DELETE } from "@medusajs/medusa/api/admin/customers/[id]/route";
