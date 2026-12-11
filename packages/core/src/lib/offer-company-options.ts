import type { MedusaRequest, MedusaResponse, MedusaNextFunction } from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { raw } from "@medusajs/framework/mikro-orm/core";
import { z } from "@medusajs/framework/zod";
import { authorizeAdmin } from "./authorize-admin";
import { core } from "./context";
import { withSalesFilter } from "../sales-scope";

const idList = z.preprocess(value => {
  if (typeof value !== "string") return value;
  try { return JSON.parse(value); } catch { return value; }
}, z.array(z.string().trim().min(1).max(255)).max(100)).default([]);
const querySchema = z.object({
  q: z.string().trim().max(255).optional(),
  limit: z.union([z.number(), z.string().regex(/^\d+$/)]).transform(value => Number(value)).pipe(z.number().int().min(1).max(100)).default(10),
  offset: z.union([z.number(), z.string().regex(/^\d+$/)]).transform(value => Number(value)).pipe(z.number().int().min(0).max(Number.MAX_SAFE_INTEGER)).default(0),
  exclude_company_group_ids: idList,
  exclude_company_ids: idList,
}).strict();

export function offerCompanyOptionsQuery(req: Pick<MedusaRequest, "query">) {
  const parsed = querySchema.safeParse(req.query ?? {});
  if (!parsed.success) throw new MedusaError(MedusaError.Types.INVALID_DATA,
    "Use a Company name, limit 1–100, a non-negative offset and at most 100 exclusion IDs per list");
  return { ...parsed.data,
    exclude_company_group_ids: [...new Set(parsed.data.exclude_company_group_ids)].sort(),
    exclude_company_ids: [...new Set(parsed.data.exclude_company_ids)].sort(),
  };
}

const readGroups = authorizeAdmin([{ resource: "b2b_company_group", operation: "read" }]);
export function authorizeOfferCompanyExclusions(req: MedusaRequest, res: MedusaResponse, next: MedusaNextFunction) {
  if (!offerCompanyOptionsQuery(req).exclude_company_group_ids.length) return next();
  return readGroups(req, res, next);
}

/** A bounded option lookup, not the general Company directory. Exclusions and
 * the sales portfolio are applied in SQL before count and paging. */
export async function offerCompanyOptions(req: MedusaRequest, res: MedusaResponse) {
  const { q, limit, offset, exclude_company_group_ids: groupIds, exclude_company_ids: companyIds } = offerCompanyOptionsQuery(req);
  const svc = core(req.scope);
  if (groupIds.length) {
    const groups = await svc.listCompanyGroups(withSalesFilter(req.scope, { id: groupIds }, "group"), { take: groupIds.length, select: ["id"] });
    if (groups.length !== groupIds.length || new Set(groups.map(group => group.id)).size !== groupIds.length || groups.some(group => !groupIds.includes(group.id)))
      throw new MedusaError(MedusaError.Types.NOT_FOUND, "Company group resource not found");
  }
  const membership = groupIds.length ? raw(alias => `not exists (
    select 1 from b2b_company_group_membership membership
    join b2b_company_group member_group on member_group.id = membership.company_group_id
      and member_group.deleted_at is null
    where membership.company_id = ${alias}.id
      and membership.company_group_id in (${groupIds.map(() => "?").join(", ")})
      and membership.deleted_at is null
  )`, groupIds) : undefined;
  const [companies, count] = await svc.listAndCountCompanies(withSalesFilter(req.scope, {
    ...(q ? { name: { $ilike: `%${q}%` } } : {}),
    ...(companyIds.length ? { id: { $nin: companyIds } } : {}),
    ...(membership ? { [membership.toString()]: [] } : {}),
  }, "company"), { take: limit, skip: offset, select: ["id", "name"], order: { name: "ASC", id: "ASC" } });
  return res.json({ companies: companies.map(({ id, name }) => ({ id, name })), count, limit, offset });
}

export const offerCompanyOptionsMiddlewares = [{
  matcher: "/admin/b2b/offer-company-options", method: ["GET" as const],
  middlewares: [authorizeAdmin([{ resource: "b2b_company", operation: "read" }]), authorizeOfferCompanyExclusions],
}];
