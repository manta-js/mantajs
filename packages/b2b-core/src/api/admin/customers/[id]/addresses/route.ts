import {
  createCustomerAddress,
  nativeCustomerSegment,
} from "../../../../../lib/scoped-customer-routes";

/** Native address list. */
export { GET } from "@medusajs/medusa/api/admin/customers/[id]/addresses/route";

/** Native creation; the returned customer expands personal orders only. */
export const POST = createCustomerAddress(nativeCustomerSegment);
