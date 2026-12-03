import {
  listCustomers,
  nativeCustomerSegment,
} from "../../../lib/scoped-customer-routes";

/** Native B2C customer list; expanded orders are personal orders. */
export const GET = listCustomers(nativeCustomerSegment);

/** Native creation: a new customer has no order or group yet. */
export { POST } from "@medusajs/medusa/api/admin/customers/route";
