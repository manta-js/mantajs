import { authenticate } from "@medusajs/framework/http";
import type { MedusaRequest, MedusaResponse, MiddlewareRoute } from "@medusajs/framework/http";
import { ContainerRegistrationKeys, MedusaError, Modules, ProductStatus } from "@medusajs/framework/utils";
import { authorizeCompanyCatalog, requireCompanyCatalogContext } from "./company-catalog";

function invalid(): never {
  throw new MedusaError(MedusaError.Types.INVALID_DATA, "Invalid search query or pagination");
}
function integer(value: unknown, fallback: number, min: number, max: number): number {
  if (value === undefined) return fallback;
  if (typeof value !== "string" || !/^\d+$/.test(value)) invalid();
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < min || number > max) invalid();
  return number;
}

/** Ranked identities only: hydrate through the Company catalogue for live prices. */
export async function searchCompanyProducts(req: MedusaRequest, res: MedusaResponse) {
  const context = requireCompanyCatalogContext(req);
  const q = req.query.q ?? "";
  if (typeof q !== "string" || q.length > 512) invalid();
  const offset = integer(req.query.offset, 0, 0, Number.MAX_SAFE_INTEGER);
  const limit = integer(req.query.limit, 24, 1, 100);
  const search = req.scope.resolve(Modules.SEARCH, { allowUnregistered: true });
  if (!search) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "The Search Module is not installed");
  }
  const index = search.getIndex("product");
  // Fail closed rather than relying on a provider to ignore unknown filters or
  // allowing query.search to hydrate a non-indexed ID through the global graph.
  if (index.entity !== "product" || index.fields.status?.filterable !== true ||
      index.fields.sales_channel_ids?.filterable !== true ||
      !search.listRetrievableFields("product").includes("id")) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "A scoped product search index is required");
  }
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY);
  const { search_result: result } = await query.search({
    entity: "product",
    fields: ["id"],
    filters: { q: q.trim(), status: ProductStatus.PUBLISHED, sales_channel_ids: [context.salesChannelId] },
    pagination: { skip: offset, take: limit },
    search_options: { count: "estimated" },
  });
  res.json({ ids: result.hits.map((hit) => hit.id), count: result.metadata.count, offset, limit });
}

export const companySearchMiddlewares: MiddlewareRoute[] = [{
  matcher: "/store/b2b/companies/:company_id/search",
  method: "GET",
  middlewares: [authenticate("customer", ["session", "bearer"]), authorizeCompanyCatalog],
}];
