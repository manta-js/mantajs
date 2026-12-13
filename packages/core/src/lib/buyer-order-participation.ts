import type { MedusaRequest, MedusaResponse, MedusaNextFunction } from "@medusajs/framework/http";
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils";
import { raw } from "@medusajs/framework/mikro-orm/core";
import { authorizeAdmin } from "./authorize-admin";
import { scopedOrderFilters } from "./order-segmentation";
import { currentSalesScope, hasSalesSelection, salesResourceSql } from "../sales-scope";

/** A Buyer participates by explicit contact/provenance or by placing the order.
 * Merchant/system actors never become Buyers through an equal actor id. */
export function buyerOrderParticipationFilter(buyerId: string) {
  const predicate = raw(alias => `(${alias}.customer_id = ? or exists (
    select 1 from b2b_order_context participant
    where participant.order_id = ${alias}.id and participant.deleted_at is null
      and (participant.customer_id = ? or (
        participant.placed_by_actor_type = 'customer' and participant.placed_by_actor_id = ?
      ))
  ))`, [buyerId, buyerId, buyerId]);
  return { [predicate.toString()]: [] };
}

/** Rebuild the transient predicate at every DB call, including CSV cursor pages. */
export function buyerOrderListFilters(input: Record<string, any>) {
  const { buyer_id: buyerId, ...nativeFilters } = input;
  if (buyerId === undefined) return nativeFilters;
  if (typeof buyerId !== "string" || !buyerId.trim() || buyerId.length > 255)
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Invalid Buyer filter");
  return scopedOrderFilters(nativeFilters, buyerOrderParticipationFilter(buyerId));
}

const readBuyerOrders = authorizeAdmin([
  { resource: "order", operation: "read" },
  { resource: "customer", operation: "read" },
]);

/** The Buyer filter adds Customer authority; it never broadens Order/Sales scope. */
export async function assertBuyerOrderAccess(req: MedusaRequest, res: MedusaResponse) {
  const buyerId = req.filterableFields?.buyer_id;
  if (buyerId === undefined) return;
  if (typeof buyerId !== "string" || !buyerId.trim() || buyerId.length > 255)
    throw new MedusaError(MedusaError.Types.INVALID_DATA, "Invalid Buyer filter");
  await new Promise<void>((resolve, reject) => {
    Promise.resolve(readBuyerOrders(req, res, error => error ? reject(error) : resolve())).catch(reject);
  });
  // Match the Buyer resource guard: Customer exists with a live membership link,
  // active or historical. An explicit tracking choice is not a Company ACL:
  // Order responsibility can survive a later Company reassignment.
  const restricted = currentSalesScope(req.scope)?.restricted === true;
  const companyScope = restricted && hasSalesSelection(req.scope)
    ? salesResourceSql(req.scope, "owned", "historical_buyer") : undefined;
  if (restricted && hasSalesSelection(req.scope) && !companyScope)
    throw new MedusaError(MedusaError.Types.FORBIDDEN, "Buyer portfolio scope unavailable");
  // The Customer directory's Sales filter intentionally requires active links.
  // This resource lookup instead scopes the same historical membership row.
  const membership = raw(alias => `exists (
    select 1 from b2b_buyer historical_buyer
    where historical_buyer.customer_id = ${alias}.id and historical_buyer.deleted_at is null
      ${companyScope ? `and (${companyScope.sql})` : ""}
  )`, companyScope?.bindings || []);
  const { data } = await req.scope.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "customer", fields: ["id"],
    filters: { id: buyerId, [membership.toString()]: [] },
  });
  if (!data.some((customer: { id: string }) => customer.id === buyerId))
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "Buyer not found");
}

export async function guardBuyerOrderFilter(req: MedusaRequest, res: MedusaResponse, next: MedusaNextFunction) {
  await assertBuyerOrderAccess(req, res);
  return next();
}
