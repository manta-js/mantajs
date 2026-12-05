import { withSalesFilter } from "../../../../../../sales-scope";
import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import {
  ContainerRegistrationKeys,
  remoteQueryObjectFromString,
} from "@medusajs/framework/utils";
import { core } from "../../../../../../lib/context";
import { withBuyerCompanies } from "../../../../../../lib/buyers";
import {
  customerRelationFields,
  withScopedCustomerRelations,
} from "../../../../../../lib/native-segmentation";

/**
 * Native customer list for the Buyer picker of a Company: B2C customers and
 * Buyers of other Companies, without the active Buyers of this Company.
 * Expanded orders are Company orders, as on the Buyer routes.
 */
export async function GET(req: MedusaRequest, res: MedusaResponse) {
  res.setHeader("Cache-Control", "private, no-store");
  const company_id = req.params.company_id;
  const svc = core(req.scope);
  await svc.retrieveCompany(company_id);
  const members = await svc.listBuyers(
    { company_id, active: true },
    { take: null, select: ["customer_id"] },
  );
  const split = customerRelationFields(req.queryConfig.fields);
  const filters = withSalesFilter(
    req.scope,
    req.filterableFields ?? {},
    "customer",
  ) as Record<string, any>;
  const remoteQuery = req.scope.resolve(ContainerRegistrationKeys.REMOTE_QUERY);
  const { rows, metadata } = await remoteQuery(
    remoteQueryObjectFromString({
      entryPoint: "customers",
      variables: {
        // Search (q) stays top-level; the exclusion joins any native $and.
        filters: members.length
          ? {
              ...filters,
              $and: [
                ...(filters.$and ?? []),
                { id: { $nin: members.map((buyer) => buyer.customer_id) } },
              ],
            }
          : filters,
        ...req.queryConfig.pagination,
      },
      fields: split.customer,
    }),
  );
  const customers = await withScopedCustomerRelations(req.scope, rows, split, {
    type: "company",
  });
  return res.json({
    customers: await withBuyerCompanies(req.scope, customers),
    count: metadata.count,
    offset: metadata.skip,
    limit: metadata.take,
  });
}
