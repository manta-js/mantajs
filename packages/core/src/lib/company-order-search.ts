import type { MedusaContainer } from "@medusajs/framework/types";
import { DALUtils, MedusaError, Modules } from "@medusajs/framework/utils";
import { raw } from "@medusajs/framework/mikro-orm/core";

const nativeOrderSearch = DALUtils.mikroOrmFreeTextSearchFilterOptionsFactory("Order");
type NativeSearchManager = Parameters<typeof nativeOrderSearch.cond>[2];

/** Pinned Medusa 2.23.1 adapter: read the Order module's discovered metadata,
 * without changing its manager, filters or B2C service. There is no global
 * HTTP-container manager with the Order module's model metadata. */
function orderSearchManager(scope: MedusaContainer): NativeSearchManager {
  if (require("@medusajs/medusa/package.json").version !== "2.23.1")
    throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "Company Order search adapter requires Medusa 2.23.1");
  const service = scope.resolve<any>(Modules.ORDER);
  const manager = service?.baseRepository_?.getActiveManager?.();
  if (!manager?.getDriver)
    throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "Native Order search metadata unavailable");
  try {
    if (!manager.getDriver().getMetadata().get("Order")) throw Error("Missing Order metadata");
  } catch {
    throw new MedusaError(MedusaError.Types.UNEXPECTED_STATE, "Native Order search metadata unavailable");
  }
  return manager;
}

/** Extend q through the same native predicate factory, before native count and
 * paging. Each native token remains an AND, with native searchable fields OR
 * the attributed Company and current native Customer fields for that token.
 * Do not leave q beside this predicate: the module's global q filter would
 * intersect it and discard matches found only in Company/Customer. */
export function companyOrderSearchFilters(scope: MedusaContainer, input: Record<string, any>) {
  const { q, ...filters } = input;
  if (q === undefined) return input;
  if (typeof q !== "string")
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Invalid order search term");
  const tokens = q.split(/\s+/).filter(Boolean);
  if (!tokens.length) return filters;
  const manager = orderSearchManager(scope);
  const search = tokens.map(token => {
    // Native q deliberately uses ILIKE wildcard semantics; preserve them here.
    const term = `%${token}%`;
    const extension = raw(alias => `(exists (
      select 1 from b2b_order_context search_context
      left join b2b_company search_company on search_company.id = search_context.company_id
        and search_company.deleted_at is null
      where search_context.order_id = ${alias}.id and search_context.deleted_at is null
        and (search_company.name ilike ? or search_context.snapshot->'company'->>'name' ilike ?)
    ) or exists (
      select 1 from customer search_customer
      where search_customer.id = ${alias}.customer_id and search_customer.deleted_at is null
        and (search_customer.first_name ilike ? or search_customer.last_name ilike ? or search_customer.email ilike ?)
    ))`, [term, term, term, term, term]);
    // A displayed #number is a UI convenience; native display_id is numeric.
    return { $or: [
      nativeOrderSearch.cond({ value: /^#\d+$/.test(token) ? token.slice(1) : token, fromEntity: "Order" }, "read", manager),
      { [extension.toString()]: [] },
    ] };
  });
  return { ...filters, $and: [...(filters.$and ?? []), ...search] };
}
