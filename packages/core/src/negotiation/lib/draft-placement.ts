import type { MedusaContainer } from "@medusajs/framework/types";
import { MedusaError } from "@medusajs/framework/utils";
import { b2b, service } from "./context";
import { nativeNegotiatedDraft, negotiationBuyer } from "./draft-purchase";
import { withPropositionLease } from "./lease";
import { draftSnapshotHash, negotiatedDraftSnapshot } from "./draft-snapshot";
import type { DraftPlacementExtension } from "./draft-placement-types";
const hooks = ["validateDraftPlacement", "prepareDraftPlacement", "completeDraftPlacement", "compensateDraftPlacement"] as const;
export function draftPlacementExtensions(scope: MedusaContainer): readonly DraftPlacementExtension[] {
 const list = b2b(scope).extensions?.list?.() ?? [];
 const providers: DraftPlacementExtension[] = [];
 for (const extension of list) {
  const count = hooks.filter(key => typeof extension[key] === "function").length;
  if (!count) continue;
  if (count !== hooks.length) throw new MedusaError(MedusaError.Types.INVALID_DATA, `Draft placement extension ${extension.id} must declare all four lifecycle hooks`);
  providers.push(extension);
 }
 return providers;
}
export const draftAuthorityHash = (companyId: string, customerId: string, buyer: any) => draftSnapshotHash({ company_id: companyId, customer_id: customerId, buyer_id: buyer.id, role: buyer.role, active: buyer.active });
/** Advisory only: never returns IDs, secrets, receipts or a grant to call PSP. */
export async function readDraftPlacementAuthorization(scope: MedusaContainer, input: { company_id: string; customer_id: string; draft_order_id: string }) {
 const buyer = await negotiationBuyer(scope, input.company_id, input.customer_id);
 const [proposition] = await service(scope).listPropositions({ draft_order_id: input.draft_order_id, company_id: input.company_id }, { take: 1 });
 if (!proposition) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Negotiated Company Draft not found");
 return withPropositionLease(scope, proposition.id, async () => {
  const [attempt] = await service(scope).listPropositionPlacementAttempts({ draft_order_id: input.draft_order_id, company_id: input.company_id, state: { $ne: "canceled" } }, { take: 1 });
  if (!attempt) return { state: "none" as const, resume_available: false };
  let resume = false;
  try {
   const fresh = await service(scope).retrieveProposition(proposition.id); const native = await nativeNegotiatedDraft(scope, input.draft_order_id);
   const [acceptance] = await service(scope).listPropositionAcceptances({ id: attempt.acceptance_id, proposition_id: fresh.id, company_id: input.company_id, revision: fresh.revision }, { take: 1 });
   const [binding] = await b2b(scope).listOrderContexts({ order_id: native.id, company_id: input.company_id }, { take: 1 });
   const providers = new Set(draftPlacementExtensions(scope).map(extension => extension.id));
   resume = Boolean(binding && binding.order_id === native.id && binding.company_id === input.company_id && acceptance && attempt.customer_id === input.customer_id && attempt.revision === fresh.revision && attempt.authority_hash === draftAuthorityHash(input.company_id, input.customer_id, buyer) && attempt.snapshot_hash === draftSnapshotHash(negotiatedDraftSnapshot(native, input.company_id, fresh.id, fresh.revision)) && Object.keys(attempt.receipts ?? {}).every(id => providers.has(id)) && ["preparing", "prepared", "session_bound", "converted", "committed"].includes(attempt.state));
  } catch { resume = false; }
  return { state: attempt.state, resume_available: resume, reconciliation_required: attempt.state === "reconciliation_required" };
 });
}
