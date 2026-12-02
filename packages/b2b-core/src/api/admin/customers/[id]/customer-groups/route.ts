import {
  linkCustomerGroups,
  nativeCustomerSegment,
} from "../../../../../lib/scoped-customer-routes";

/** Native group links; the returned customer expands personal orders and B2C members. */
export const POST = linkCustomerGroups(nativeCustomerSegment);
