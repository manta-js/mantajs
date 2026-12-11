import { buyerSegment, listCustomers } from "../../../../lib/scoped-customer-routes";
import { buyerLifecycleFilter } from "../../../../lib/buyer-lifecycle";
import type { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http";

/** Lifecycle joins the native filters before the database count and pagination. */
export const GET = (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const { lifecycle, ...nativeFilters } = req.filterableFields ?? {};
  req.filterableFields = nativeFilters;
  return listCustomers({ ...buyerSegment, filter: () => ({
    ...buyerSegment.filter?.(), ...buyerLifecycleFilter(req.scope, lifecycle as string | undefined),
  }) })(req, res);
};
