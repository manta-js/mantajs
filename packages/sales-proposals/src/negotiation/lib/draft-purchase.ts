import { deliveryDeferred, currentCheckoutDelivery, assertCheckoutDelivery } from "./deferred-delivery";
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils";
import type { MedusaContainer } from "@medusajs/framework/types";
import { requireCompany } from "@mantajs/core/lib/context";
import { companyRole } from "@mantajs/core/lib/company-roles";
import { b2b, getProposition, orderFields, service } from "./context";
import { assertQuoteOpen } from "./quote-policy";
import { assertNoPendingNativeEdit } from "./pending-edit";
import { assertPropositionTransferComplete } from "./cart-transfer";
import { commercialSignature, conflict } from "./policy";
import { negotiatedDraftSnapshot, draftSnapshotHash } from "./draft-snapshot";
export const negotiatedDraftRawFields = ["raw_total", "raw_credit_line_total", "items.raw_unit_price", "items.raw_quantity", "items.raw_total", "items.adjustments.raw_amount", "shipping_methods.raw_amount", "shipping_methods.adjustments.raw_amount"];
export async function nativeNegotiatedDraft(scope: MedusaContainer, id: string) {
 const { data } = await scope.resolve<any>(ContainerRegistrationKeys.QUERY).graph({ entity: "order", fields: [...new Set([...orderFields, ...negotiatedDraftRawFields])], filters: { id } }, { throwIfKeyNotFound: true });
 if (data[0]?.id !== id) conflict("Native Draft not found"); return data[0];
}
export async function negotiationBuyer(scope: MedusaContainer, companyId: string, customerId: string) {
 await requireCompany(scope, companyId, customerId);
 const [buyer] = await b2b(scope).listBuyers({ company_id: companyId, customer_id: customerId, active: true }, { take: 1 });
 if (!buyer || buyer.company_id !== companyId || buyer.customer_id !== customerId || !buyer.active) conflict("Active Company Buyer required");
 return { ...buyer, role: companyRole(buyer.role) };
}
/** Delivery belongs to its original selector. Only the exact Company Admin
 * named by an active approval may reuse it, and only for that accepted revision.
 * The provider still verifies the full snapshot and reserves before payment. */
export async function checkPlacementDelivery(scope: MedusaContainer, p: any, native: any, customerId: string) {
 const selected = currentCheckoutDelivery(p, native);
 if (selected?.customer_id && selected.customer_id !== customerId) {
  const providers = b2b(scope).extensions?.list?.() ?? [];
  const delegate = providers.find((e: any) => e.placementApproval && typeof e.canUseApprovedDelivery === "function");
  if (delegate && await delegate.canUseApprovedDelivery({
   company_id: p.company_id, customer_id: customerId, draft_order_id: native.id,
   requester_id: selected.customer_id, revision: p.revision, proposition_id: p.id,
  }, { container: scope }) === true) return assertCheckoutDelivery(p, native, selected.customer_id);
 }
 return assertCheckoutDelivery(p, native, customerId);
}
export async function readDraftOffer(scope: MedusaContainer, companyId: string, customerId: string, propositionId: string, { advisory = false }: { advisory?: boolean } = {}) {
 const p = await getProposition(scope, companyId, propositionId, customerId, true); const buyer = await negotiationBuyer(scope, companyId, customerId);
 assertQuoteOpen(p); if (p.status !== "published") conflict("Only the current published offer can be accepted or placed");
 await assertPropositionTransferComplete(scope, p);
 if (advisory) {
  // A display read does not own exclusion; placement repeats this check under its lease.
  const changes = await scope.resolve<any>(Modules.ORDER).listOrderChanges({ order_id: p.draft_order_id, status: ["pending", "requested"] });
  if (changes.length) throw new MedusaError(MedusaError.Types.CONFLICT, "Finish or cancel the native draft editing before accepting this offer", "draft_edit_pending");
 } else await assertNoPendingNativeEdit(scope, p);
 const native = await nativeNegotiatedDraft(scope, p.draft_order_id);
 const [binding] = await b2b(scope).listOrderContexts({ order_id: p.draft_order_id, company_id: companyId }, { take: 1 });
 if (!binding || binding.order_id !== p.draft_order_id || binding.company_id !== companyId || native.is_draft_order !== true) conflict("The actual native Company Draft is required");
 if (native.metadata?.b2b_context?.company_id && native.metadata.b2b_context.company_id !== companyId) conflict("Native Draft Company attribution changed");
 const company = await b2b(scope).retrieveCompany(companyId); if (company.currency_code && company.currency_code !== native.currency_code) conflict("Company currency and Draft differ");
 if (deliveryDeferred(p)) await checkPlacementDelivery(scope, p, native, customerId);
 const snapshot = negotiatedDraftSnapshot(native, companyId, p.id, p.revision);
 const [accepted] = await service(scope).listPropositionAcceptances({ proposition_id: p.id, company_id: companyId, revision: p.revision }, { take: 1 });
 if (!p.published_snapshot || (accepted ? accepted.snapshot_hash !== draftSnapshotHash(snapshot) : !deliveryDeferred(p) && commercialSignature(native) !== commercialSignature(p.published_snapshot))) conflict("Native Draft changed after publication or acceptance; ask for a new offer revision");
 return { p, buyer, order: native, snapshot, snapshot_hash: draftSnapshotHash(snapshot) };
}
/** Advisory committed-state view of a real Draft. It neither reserves authority nor
 * excludes financial mutations; submission/placement revalidates under its own lease. */
export async function readNegotiatedDraftPurchase(scope: MedusaContainer, input: { company_id: string; customer_id: string; draft_order_id: string }) {
 const [found] = await service(scope).listPropositions({ draft_order_id: input.draft_order_id, company_id: input.company_id }, { take: 1 });
 if (!found) conflict("Negotiated Company Draft not found");
 const checked = await readDraftOffer(scope, input.company_id, input.customer_id, found.id, { advisory: true });
 const [acceptance] = await service(scope).listPropositionAcceptances({ proposition_id: found.id, company_id: input.company_id, revision: checked.p.revision }, { take: 1 });
 if (!acceptance || acceptance.draft_order_id !== checked.order.id || acceptance.snapshot_hash !== checked.snapshot_hash) conflict("A current immutable commercial acceptance is required before Draft placement");
 return { order: checked.order, proposition_id: checked.p.id, revision: checked.p.revision, acceptance_id: acceptance.id };
}
