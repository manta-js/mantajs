import type {
  MedusaRequest,
  MedusaResponse,
  MedusaNextFunction,
} from "@medusajs/framework/http";
import { MedusaError } from "@medusajs/framework/utils";
import { core } from "./context";
import { raw } from "@medusajs/framework/mikro-orm/core";

export type OrderAttribution =
  | { type: "personal" }
  | { type: "company"; company_id?: string };

/**
 * SQL predicate: a live Core placement is the durable origin of the order.
 * Core writes the placement before the native order commit and the order names
 * it, bound to the order customer, until the attribution transaction binds its
 * `order_id`. The bound placement stays live after success, so a compensation
 * that removes the attribution before deleting the native order never makes the
 * order personal. Metadata alone never qualifies an order.
 */
export const companyPlacementOrder = (order: string) => `exists (
      select 1 from b2b_order_placement placement
      where placement.deleted_at is null
        and (
          placement.order_id = ${order}.id
          or (
            placement.order_id is null
            and placement.id = ${order}.metadata->>'b2b_placement'
            and placement.customer_id is not distinct from ${order}.customer_id
          )
        )
    )`;

/**
 * SQL predicate: the order is attributed to a Company or has a live Company
 * placement (pending attribution, or a compensation in progress). The personal
 * segment excludes both; B2B routes still require the attribution itself.
 */
export const companyOriginOrder = (order: string) => `(exists (
      select 1 from b2b_order_context ctx
      where ctx.order_id = ${order}.id and ctx.deleted_at is null
    ) or ${companyPlacementOrder(order)})`;

/** Create at the database call boundary, never persist the ephemeral raw key in a workflow input. */
export function orderAttributionFilter(attribution: OrderAttribution, options: { privateDraft?: boolean } = {}) {
  if (attribution.type === "personal") {
    const predicate = raw((alias) => `not ${companyOriginOrder(alias)}`);
    return { [predicate.toString()]: [] };
  }
  const companyId = attribution.company_id;
  const predicate = raw(
    (alias) => `exists (
      select 1 from b2b_order_context ctx
      where ctx.order_id = ${alias}.id and ctx.deleted_at is null
      ${companyId ? "and ctx.company_id = ?" : ""}
      ${options.privateDraft ? "and not exists (select 1 from b2b_draft_delegation delegated where delegated.draft_order_id = ctx.order_id)" : ""}
    )`,
    companyId ? [companyId] : [],
  );
  return { [predicate.toString()]: [] };
}

/**
 * Order filters joined with scope predicates. The module service reads the
 * native free-text search (q) from the top-level filters only: inside `$and`
 * the ORM takes it for an Order column. Every other filter joins the `$and`.
 */
export function scopedOrderFilters(
  ...parts: Record<string, any>[]
): Record<string, any> {
  const terms = new Set<unknown>();
  const scoped = parts.map(({ q, ...rest }) => {
    if (q !== undefined) terms.add(q);
    return rest;
  });
  if (terms.size > 1)
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Only one search term (q) is supported",
    );
  const [q] = terms;
  return { ...(terms.size ? { q } : {}), $and: scoped };
}

/** Explicit full-ID export retained for public API compatibility. Lists use orderAttributionFilter instead. */
export async function companyOrderIds(
  scope: MedusaRequest["scope"],
  companyId?: string,
) {
  const ids: string[] = [];
  for (let skip = 0; ; skip += 1000) {
    const page = await core(scope).listOrderContexts(
      companyId ? { company_id: companyId } : {},
      { take: 1000, skip, select: ["order_id"], order: { id: "ASC" } },
    );
    ids.push(...page.map((context) => context.order_id));
    if (page.length < 1000) return ids;
  }
}

/** Route middleware: runs after native validation, before native query and pagination. */
export async function restrictNativeOrderList(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction,
) {
  res.setHeader("Cache-Control", "private, no-store");
  // The asynchronous native export is served by our scoped export workflow;
  // its durable input contains the attribution descriptor, never this raw key.
  if (req.method !== "POST")
    req.filterableFields = scopedOrderFilters(
      req.filterableFields ?? {},
      orderAttributionFilter({ type: "personal" }),
    );
  return next();
}
