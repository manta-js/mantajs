import { companyOrderSearchFilters } from "./company-order-search";
import { buyerOrderListFilters, guardBuyerOrderFilter } from "./buyer-order-participation";
import { withSalesFilter } from "../sales-scope";
import {
  validateAndTransformQuery,
  type MedusaNextFunction,
  type MedusaRequest,
  type MedusaResponse,
} from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { AdminGetOrdersParams } from "@medusajs/medusa/api/admin/orders/validators";
import { listTransformQueryConfig } from "@medusajs/medusa/api/admin/orders/query-config";
import { core } from "./context";
import {
  companyOrderListInput,
  listCompanyOrders,
} from "../steps/company-resources";

/**
 * Company order lists speak the native Admin order list contract: native
 * validator, `fields` (explicit, `+`/`-`), filters, `q`, sort and count. The
 * B2B extension keeps the filters the list accepted before (`email`,
 * `display_id`) and, on the collection, the `company_id` filter.
 */
const legacyFilters = z.object({
  email: z.union([z.string(), z.array(z.string())]).optional(),
  display_id: z.union([z.string(), z.array(z.string())]).optional(),
});
export const AdminGetCompanyOrdersParams =
  AdminGetOrdersParams.and(legacyFilters);
export const AdminGetB2BOrdersParams = AdminGetOrdersParams.and(
  legacyFilters.extend({ company_id: z.string().min(1).optional(), buyer_id: z.string().trim().min(1).max(255).optional() }),
);

/**
 * The B2B lists keep their page bounds: 1 to 100 rows, non-negative offset.
 * The native transform has already applied its default limit.
 */
function companyOrderPage(req: MedusaRequest) {
  const { skip, take } = req.queryConfig.pagination ?? {};
  if (
    typeof take !== "number" ||
    !Number.isInteger(take) ||
    take < 1 ||
    take > 100 ||
    typeof skip !== "number" ||
    !Number.isInteger(skip) ||
    skip < 0
  )
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Use a limit between 1 and 100 and a non-negative offset",
    );
  return { skip, take };
}

export function companyOrderPageBounds(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction,
) {
  companyOrderPage(req);
  return next();
}

export const companyOrderListMiddlewares = [
  {
    matcher: "/admin/b2b/orders",
    method: ["GET" as const],
    middlewares: [
      validateAndTransformQuery(
        AdminGetB2BOrdersParams,
        listTransformQueryConfig,
      ),
      companyOrderPageBounds,
      guardBuyerOrderFilter,
    ],
  },
  {
    matcher: "/admin/b2b/companies/:company_id/orders",
    method: ["GET" as const],
    middlewares: [
      validateAndTransformQuery(
        AdminGetCompanyOrdersParams,
        listTransformQueryConfig,
      ),
      companyOrderPageBounds,
    ],
  },
];

/**
 * Workflow input from the validated native query, scoped to one Company or to
 * every Company order. Sorting defaults to the newest orders; the id breaks
 * ties so pages never overlap.
 */
export function companyOrderListQuery(req: MedusaRequest, companyId?: string) {
  const { company_id: _companyFilter, ...filters } = req.filterableFields ?? {};
  const { skip, take } = companyOrderPage(req);
  const { order } = req.queryConfig.pagination;
  const sort: Record<string, any> =
    order && Object.keys(order).length ? order : { created_at: "DESC" };
  return companyOrderListInput(companyId, req.queryConfig.fields, [buyerOrderListFilters(companyOrderSearchFilters(req.scope, filters))], {
    skip,
    take,
    order: "id" in sort ? sort : { ...sort, id: "ASC" },
  });
}

async function respondCompanyOrders(
  req: MedusaRequest,
  res: MedusaResponse,
  companyId?: string,
) {
  const input = companyOrderListQuery(req, companyId);
  input.variables.filters = withSalesFilter(
    req.scope,
    input.variables.filters,
    "order",
  );
  const { orders, count } = await listCompanyOrders(req.scope, input);
  return res.json({
    orders,
    count,
    offset: input.variables.skip,
    limit: input.variables.take,
  });
}

/** GET /admin/b2b/orders: every Company order, or one Company with `company_id`. */
export async function listB2BOrders(req: MedusaRequest, res: MedusaResponse) {
  const companyId = req.filterableFields?.company_id;
  return respondCompanyOrders(
    req,
    res,
    typeof companyId === "string" ? companyId : undefined,
  );
}

/** GET /admin/b2b/companies/:company_id/orders: the path Company only. */
export async function companyOrders(req: MedusaRequest, res: MedusaResponse) {
  await core(req.scope).retrieveCompany(req.params.company_id);
  return respondCompanyOrders(req, res, req.params.company_id);
}
