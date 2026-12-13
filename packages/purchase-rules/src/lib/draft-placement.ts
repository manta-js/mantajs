import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, MathBN, MedusaError } from "@medusajs/framework/utils";
import { readNegotiatedDraftPurchase, withPropositionLease, type DraftPlacementInput } from "@mantajs/core/negotiation";
import { validateCartQuantities } from "./lists-runtime";
import { merchandiseAmount } from "./policy";
import { evaluateResourceMinimum } from "./runtime";
import { purchaseRulesEnabled } from "./settings";
/** Validation only. This module never returns a financial authorization receipt. */
export async function validateDraftPurchaseRules(scope: MedusaContainer, input: DraftPlacementInput) {
 if (!(await purchaseRulesEnabled(scope))) return;
 if (input.schema_version !== 1 || input.operation !== "draft.complete" || input.resource_reference?.type !== "draft_order" || input.cart_id !== null || input.actor?.type !== "customer" || input.actor.id !== input.customer_id) throw new MedusaError(MedusaError.Types.INVALID_DATA, "A server-bound native Draft placement is required");
 return withPropositionLease(scope, input.proposition_id, async () => {
  const checked = await readNegotiatedDraftPurchase(scope, { company_id: input.company_id, customer_id: input.customer_id, draft_order_id: input.resource_reference.id });
  if (checked.proposition_id !== input.proposition_id || checked.revision !== input.resource_revision || checked.acceptance_id !== input.acceptance_id) throw new MedusaError(MedusaError.Types.CONFLICT, "Draft acceptance or revision changed");
  const { data } = await scope.resolve(ContainerRegistrationKeys.QUERY).graph({ entity: "order", fields: ["id", "is_draft_order", "currency_code", "item_total", "item_tax_total", "raw_item_total", "raw_item_tax_total", "items.id", "items.variant_id", "items.quantity", "items.raw_quantity"], filters: { id: input.resource_reference.id } });
  const draft = data[0];
  if (!draft || draft.id !== checked.order.id || draft.is_draft_order !== true || draft.currency_code !== checked.order.currency_code || draft.raw_item_total === undefined || draft.raw_item_tax_total === undefined || !Array.isArray(draft.items)) throw new MedusaError(MedusaError.Types.INVALID_DATA, "Authoritative native Draft merchandise totals are required");
  const items = draft.items.map((item: any) => {
   const quantity = MathBN.convert(item.raw_quantity ?? item.quantity);
   if (!quantity.isFinite() || !quantity.isInteger() || quantity.lt(1) || quantity.gt(Number.MAX_SAFE_INTEGER)) throw new MedusaError(MedusaError.Types.INVALID_DATA, "A positive safe integer Draft quantity is required");
   return { variant_id: item.variant_id ?? null, quantity: quantity.toNumber() };
  });
  await validateCartQuantities(scope, input.company_id, items);
  const minimum = await evaluateResourceMinimum(scope, { company_id: input.company_id, currency_code: draft.currency_code, merchandise_amount: merchandiseAmount(draft) });
  if (!minimum.allowed) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, `Minimum merchandise amount is ${minimum.minimum_amount} ${minimum.currency_code}; missing ${minimum.missing_amount}`, "purchase_minimum_not_met");
 });
}
