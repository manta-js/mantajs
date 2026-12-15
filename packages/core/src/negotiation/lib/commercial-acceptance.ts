import { deliveryDeferred, merchandiseSignature } from "./deferred-delivery";
import { publicSnapshot } from "./policy";
import { draftPlacementExtensions, readDraftPlacementAuthorization } from "./draft-placement";
import type { MedusaContainer } from "@medusajs/framework/types";
import { service } from "./context";
import { readDraftOffer, negotiationBuyer } from "./draft-purchase";
import { withPropositionLease } from "./lease";
import { assertRevision, commercialSignature, conflict } from "./policy";
export const publicAcceptance = (value: any) => value ? { id: value.id, proposition_id: value.proposition_id, company_id: value.company_id, draft_order_id: value.draft_order_id, revision: value.revision, accepted_by_customer_id: value.accepted_by_customer_id, accepted_by_buyer_id: value.accepted_by_buyer_id, accepted_at: value.accepted_at, snapshot: value.snapshot } : null;
export async function acceptProposition(scope: MedusaContainer, input: { company_id: string; proposition_id: string; customer_id: string; revision: number; draft_version?: number }) {
 return withPropositionLease(scope, input.proposition_id, async () => {
  const checked = await readDraftOffer(scope, input.company_id, input.customer_id, input.proposition_id); assertRevision(checked.p, input.revision);
  if (deliveryDeferred(checked.p) && input.draft_version !== checked.order.version) conflict("Review the current final checkout total and supply its draft_version before acceptance");
  return service(scope).recordPropositionAcceptance({ proposition_id: checked.p.id, company_id: input.company_id, draft_order_id: checked.order.id, revision: checked.p.revision, accepted_by_customer_id: input.customer_id, accepted_by_buyer_id: checked.buyer.id, snapshot: JSON.parse(JSON.stringify(deliveryDeferred(checked.p) ? publicSnapshot(checked.order) : checked.p.published_snapshot)), commercial_signature: commercialSignature(checked.order), financial_snapshot: checked.snapshot, snapshot_hash: checked.snapshot_hash });
 });
}

/** Store capabilities are advisory; the final operation always revalidates and
 * reserves under the server lease. Payment-option presence is not acceptance. */
export async function projectDraftCommercial(scope: MedusaContainer, p: any, customerId?: string) {
 const [record] = await service(scope).listPropositionAcceptances({ proposition_id: p.id, company_id: p.company_id, revision: p.revision }, { take: 1 });
 const actions = { accept: false, place: false, request_approval: false, resume_placement: false };
 const current = Boolean(record && record.draft_order_id === p.draft_order_id && (deliveryDeferred(p) ? merchandiseSignature(record.snapshot) === merchandiseSignature(p.published_snapshot) : record.commercial_signature === commercialSignature(p.published_snapshot)));
 const placement = current && customerId ? await readDraftPlacementAuthorization(scope, { company_id: p.company_id, customer_id: customerId, draft_order_id: p.draft_order_id }) : { state: "none", resume_available: false, finalization_available: false };
 actions.resume_placement = placement.state !== "none" && placement.resume_available;
 if (placement.finalization_available || (placement.state !== "none" && !placement.resume_available) || p.status !== "published" || (p.expires_at && new Date(p.expires_at).getTime() <= Date.now())) return { commercial_acceptance: current ? publicAcceptance(record) : null, allowed_actions: actions, placement };
 actions.accept = Boolean(customerId) && (!current || record.accepted_by_customer_id === customerId);
 if (current && customerId) {
  const buyer = await negotiationBuyer(scope, p.company_id, customerId); const providers = draftPlacementExtensions(scope);
  actions.request_approval = buyer.role === "employee" && providers.some(provider => provider.placementApproval === true) && placement.state === "none";
  if ((placement.state === "none" || placement.resume_available)) {
   const input = { schema_version: 1 as const, operation: "draft.complete" as const, resource_reference: { type: "draft_order" as const, id: p.draft_order_id }, cart_id: null, company_id: p.company_id, customer_id: customerId, actor: { type: "customer" as const, id: customerId }, proposition_id: p.id, resource_revision: p.revision, acceptance_id: record.id, idempotency_key: `draft-advisory:${record.id}:${customerId}` };
   try { for (const provider of providers) await provider.validateDraftPlacement(input, { container: scope }); actions.place = true; } catch { actions.place = false; }
  }
 }
 return { commercial_acceptance: current ? publicAcceptance(record) : null, allowed_actions: actions, placement };
}
