import type { MedusaContainer } from "@medusajs/framework/types";
import { MedusaError } from "@medusajs/framework/utils";
import { b2b, service } from "./context";
import { nativeNegotiatedDraft, negotiationBuyer } from "./draft-purchase";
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
/** The frozen, versioned approval obligation is separate from other providers' receipts. */
export function requiredDraftApprovalProviders(attempt: any): readonly string[] | null {
 const policy = attempt.approval_provider_ids;
 if (policy !== null && policy !== undefined) {
  if (policy.version !== 1 || !Array.isArray(policy.ids) || policy.ids.some((id: unknown) => typeof id !== "string" || !id) || new Set(policy.ids).size !== policy.ids.length) return null;
  return policy.ids;
 }
 // An old Member operation has no trustworthy no-approval marker. Keep it closed
 // unless its historical Approvals receipt identifies the original obligation.
 if (Object.prototype.hasOwnProperty.call(attempt.receipts ?? {}, "mantajs.approvals")) return ["mantajs.approvals"];
 return attempt.role === "employee" ? null : [];
}
export function hasRequiredDraftApprovalReceipts(attempt: any): boolean {
 const ids = requiredDraftApprovalProviders(attempt);
 return ids !== null && ids.every(id => Object.prototype.hasOwnProperty.call(attempt.receipts ?? {}, id));
}
export const draftAuthorityHash = (companyId: string, customerId: string, buyer: any) => draftSnapshotHash({ company_id: companyId, customer_id: customerId, buyer_id: buyer.id, role: buyer.role, active: buyer.active });
/** Advisory only: reads committed state without competing with financial operations.
 * Placement revalidates the resource and its authority under the exclusive lease;
 * these display hints never grant permission to initiate payment or conversion. */
export async function readDraftPlacementAuthorization(scope: MedusaContainer, input: { company_id: string; customer_id: string; draft_order_id: string }) {
 const buyer = await negotiationBuyer(scope, input.company_id, input.customer_id);
 const [proposition] = await service(scope).listPropositions({ draft_order_id: input.draft_order_id, company_id: input.company_id }, { take: 1 });
 if (!proposition) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Negotiated Company Draft not found");
 const [attempt] = await service(scope).listPropositionPlacementAttempts({ draft_order_id: input.draft_order_id, company_id: input.company_id, state: { $ne: "canceled" } }, { take: 1 });
 if (!attempt) return { state: "none" as const, resume_available: false, finalization_available: false };
 let resume = false, finalize = false; let orderId: string | undefined;
 try {
  const fresh = await service(scope).retrieveProposition(proposition.id); const native = await nativeNegotiatedDraft(scope, input.draft_order_id);
  const [acceptance] = await service(scope).listPropositionAcceptances({ id: attempt.acceptance_id, proposition_id: fresh.id, company_id: input.company_id, revision: fresh.revision }, { take: 1 });
  const [binding] = await b2b(scope).listOrderContexts({ order_id: native.id, company_id: input.company_id }, { take: 1 });
  const providers = new Set(draftPlacementExtensions(scope).map(extension => extension.id)); const converted = native.is_draft_order === false;
  const approvalIds = requiredDraftApprovalProviders(attempt);
  const coherent = Boolean(binding && binding.order_id === native.id && binding.company_id === input.company_id && acceptance && attempt.customer_id === input.customer_id && attempt.revision === fresh.revision && (converted || attempt.authority_hash === draftAuthorityHash(input.company_id, input.customer_id, buyer)) && attempt.snapshot_hash === draftSnapshotHash(negotiatedDraftSnapshot(native, input.company_id, fresh.id, fresh.revision)) && approvalIds !== null && approvalIds.every(id => providers.has(id)) && (attempt.state === "preparing" || hasRequiredDraftApprovalReceipts(attempt)) && Object.keys(attempt.receipts ?? {}).every(id => providers.has(id)));
  const open = fresh.status === "published" && (!fresh.expires_at || new Date(fresh.expires_at).getTime() > Date.now());
  resume = coherent && (converted ? fresh.status === "published" && ["converting", "converted", "committed", "reconciliation_required"].includes(attempt.state) : open && ["preparing", "prepared", "session_bound"].includes(attempt.state));
  finalize = resume && converted;
  if (coherent && converted && (finalize || fresh.status === "confirmed")) orderId = native.id;
 } catch { resume = false; }
 return { state: attempt.state, resume_available: resume, finalization_available: finalize, ...(orderId ? { order_id: orderId } : {}), reconciliation_required: attempt.state === "reconciliation_required" };
}

export const liveDraftAttempt = async (scope: MedusaContainer, draftId: string): Promise<any | undefined> => (await service(scope).listPropositionPlacementAttempts({ draft_order_id: draftId, state: { $ne: "canceled" } }, { take: 1 }))[0];
export const storedDraftAttempt = (scope: MedusaContainer, id: string): Promise<any> => service(scope).retrievePropositionPlacementAttempt(id);
export async function advanceDraftAttempt(scope: MedusaContainer, attempt: any, data: Record<string, unknown>, from = [attempt.state]) {
 const { assertPropositionLease } = await import("./lease.js"); await assertPropositionLease(attempt.proposition_id);
 return service(scope).advancePropositionPlacementAttempt({ id: attempt.id, version: attempt.version, from, data });
}
function receiptCopy(value: any): any {
 if (value === null || typeof value === "string" || typeof value === "boolean" || (typeof value === "number" && Number.isFinite(value))) return value;
 if (Array.isArray(value)) return value.map(receiptCopy);
 if (value && typeof value === "object" && Object.getPrototypeOf(value) === Object.prototype) return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, receiptCopy(item)]));
 throw new MedusaError(MedusaError.Types.INVALID_DATA, "Draft placement receipt must be JSON serializable");
}
export function draftPlacementInput(attempt: any) {
 return Object.freeze({ schema_version: 1 as const, operation: "draft.complete" as const, resource_reference: Object.freeze({ type: "draft_order" as const, id: attempt.draft_order_id as string }), cart_id: null, company_id: attempt.company_id as string, customer_id: attempt.customer_id as string, actor: Object.freeze({ type: "customer" as const, id: attempt.customer_id as string }), proposition_id: attempt.proposition_id as string, resource_revision: attempt.revision as number, acceptance_id: attempt.acceptance_id as string, idempotency_key: attempt.idempotency_key as string });
}
export async function reconcileDraftAttempt(scope: MedusaContainer, attempt: any, message: string): Promise<never> {
 if (attempt.state !== "reconciliation_required" && attempt.state !== "committed") await advanceDraftAttempt(scope, attempt, { state: "reconciliation_required" });
 throw new MedusaError(MedusaError.Types.CONFLICT, message, "draft_placement_reconciliation_required");
}
export async function verifyDraftAttempt(scope: MedusaContainer, attempt: any, customerId?: string) {
 const native = await nativeNegotiatedDraft(scope, attempt.draft_order_id);
 const p = await service(scope).retrieveProposition(attempt.proposition_id);
 const [binding] = await b2b(scope).listOrderContexts({ order_id: native.id, company_id: attempt.company_id }, { take: 1 });
 if (!binding || binding.order_id !== native.id || binding.company_id !== attempt.company_id || p.company_id !== attempt.company_id || p.draft_order_id !== native.id || p.revision !== attempt.revision || (customerId && attempt.customer_id !== customerId) || attempt.snapshot_hash !== draftSnapshotHash(negotiatedDraftSnapshot(native, attempt.company_id, p.id, p.revision))) return reconcileDraftAttempt(scope, attempt, "Draft placement resource, actor or accepted snapshot changed");
 const ids = new Set(draftPlacementExtensions(scope).map(extension => extension.id));
 const approvalIds = requiredDraftApprovalProviders(attempt);
 if (approvalIds === null || approvalIds.some(id => !ids.has(id))) return reconcileDraftAttempt(scope, attempt, "Initial Draft approval policy is missing or ambiguous");
 if (Object.keys(attempt.receipts ?? {}).some(id => !ids.has(id))) return reconcileDraftAttempt(scope, attempt, "An initial Draft receipt provider is missing");
 if (native.is_draft_order === true) {
  const buyer = await negotiationBuyer(scope, attempt.company_id, attempt.customer_id);
  if (attempt.authority_hash !== draftAuthorityHash(attempt.company_id, attempt.customer_id, buyer)) return reconcileDraftAttempt(scope, attempt, "Draft Buyer authority changed; retain the initial reservation");
  const { readNegotiatedDraftPurchase } = await import("./draft-purchase.js");
  const checked = await readNegotiatedDraftPurchase(scope, { company_id: attempt.company_id, customer_id: attempt.customer_id, draft_order_id: attempt.draft_order_id });
  if (checked.acceptance_id !== attempt.acceptance_id) return reconcileDraftAttempt(scope, attempt, "The original Draft acceptance is no longer current");
 }
 return { attempt, order: native, proposition: p };
}
/** Prepare all typed Draft providers before any PSP or native conversion. */
export async function prepareNegotiatedDraftPlacement(scope: MedusaContainer, input: { company_id: string; customer_id: string; draft_order_id: string }) {
 const { readNegotiatedDraftPurchase } = await import("./draft-purchase.js"); const { randomUUID } = await import("node:crypto");
 const checked = await readNegotiatedDraftPurchase(scope, input); const buyer = await negotiationBuyer(scope, input.company_id, input.customer_id); const providers = draftPlacementExtensions(scope);
 let attempt = await liveDraftAttempt(scope, input.draft_order_id);
 if (attempt) {
  await verifyDraftAttempt(scope, attempt, input.customer_id);
  if (["reconciliation_required", "provider_pending", "converting"].includes(attempt.state)) return reconcileDraftAttempt(scope, attempt, "Draft payment or conversion requires reconciliation");
  if (attempt.state !== "preparing") {
   const native = await nativeNegotiatedDraft(scope, attempt.draft_order_id);
   if (native.is_draft_order === true) {
    try { for (const provider of providers) await provider.validateDraftPlacement(draftPlacementInput(attempt), { container: scope }); }
    catch { return reconcileDraftAttempt(scope, attempt, "Current Draft placement policy changed; retain the initial receipt"); }
   }
   return attempt;
  }
 } else {
  const snapshot = negotiatedDraftSnapshot(checked.order, input.company_id, checked.proposition_id, checked.revision); const id = `bpplace_${randomUUID().replaceAll("-", "")}`;
  attempt = await service(scope).createPropositionPlacementAttempts({ id, proposition_id: checked.proposition_id, company_id: input.company_id, draft_order_id: input.draft_order_id, revision: checked.revision, acceptance_id: checked.acceptance_id, customer_id: input.customer_id, buyer_id: buyer.id, role: buyer.role, authority_hash: draftAuthorityHash(input.company_id, input.customer_id, buyer), snapshot, snapshot_hash: draftSnapshotHash(snapshot), idempotency_key: `manta-draft-placement:${id}`, state: "preparing", approval_provider_ids: { version: 1, ids: buyer.role === "employee" ? providers.filter(provider => provider.placementApproval === true).map(provider => provider.id) : [] }, receipts: {}, payment_sessions: [], confirmation_input: { receipt_states: {} }, version: 1 });
 }
 const payload = draftPlacementInput(attempt);
 try {
  for (const provider of providers) await provider.validateDraftPlacement(payload, { container: scope });
  for (const provider of providers) {
   if (Object.prototype.hasOwnProperty.call(attempt.receipts, provider.id)) continue;
   attempt = await advanceDraftAttempt(scope, attempt, { confirmation_input: { ...attempt.confirmation_input, preparing_provider: provider.id } });
   const receipt = await provider.prepareDraftPlacement(payload, { container: scope });
   attempt = await advanceDraftAttempt(scope, attempt, { receipts: receipt === undefined ? attempt.receipts : { ...attempt.receipts, [provider.id]: receiptCopy(receipt) }, confirmation_input: { ...attempt.confirmation_input, preparing_provider: null } });
  }
  if (!hasRequiredDraftApprovalReceipts(attempt)) throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Draft placement requires its initial approval reservation receipts");
  return advanceDraftAttempt(scope, attempt, { state: "prepared" });
 } catch (error) {
  const fresh = await storedDraftAttempt(scope, attempt.id);
  if (fresh.confirmation_input?.preparing_provider) await advanceDraftAttempt(scope, fresh, { state: "reconciliation_required" });
  else await compensateDraftPlacement(scope, fresh).catch(() => undefined);
  throw error;
 }
}
/** Only pure pre-PSP preparation or a proven native rollback can release holds. */
export async function compensateDraftPlacement(scope: MedusaContainer, attempt: any, nativeRollbackProven = false) {
 const { assertPropositionLease } = await import("./lease.js");
 const propositionId = attempt.proposition_id;
 await assertPropositionLease(propositionId);
 attempt = await storedDraftAttempt(scope, attempt.id);
 // The caller's snapshot cannot substitute its lease for another durable attempt.
 if (attempt.proposition_id !== propositionId) await assertPropositionLease(attempt.proposition_id);
 if (["committed", "canceled"].includes(attempt.state)) return;
 const native = await nativeNegotiatedDraft(scope, attempt.draft_order_id);
 if (native.is_draft_order !== true || attempt.payment_sessions?.length || (!["preparing", "prepared"].includes(attempt.state) && !nativeRollbackProven)) return reconcileDraftAttempt(scope, attempt, "Draft authorization may have funded or converted; retain its receipts");
 const providers = draftPlacementExtensions(scope); const states = { ...(attempt.confirmation_input?.receipt_states ?? {}) };
 // Check every initial obligation before releasing even one known hold. A native
 // rollback proves the Draft reverted, not that a removed provider released it.
 const ids = new Set(providers.map(provider => provider.id));
 const approvalIds = requiredDraftApprovalProviders(attempt);
 if (approvalIds === null || approvalIds.some(id => !ids.has(id)) || Object.keys(attempt.receipts ?? {}).some(id => !ids.has(id)))
  return reconcileDraftAttempt(scope, attempt, "Initial Draft receipt provider or approval policy is missing or ambiguous; retain every hold");
 if (attempt.confirmation_input?.preparing_provider)
  return reconcileDraftAttempt(scope, attempt, "Draft provider preparation has an unknown outcome; retain every hold for reconciliation");
 for (const provider of [...providers].reverse()) {
  if (!Object.prototype.hasOwnProperty.call(attempt.receipts, provider.id) || states[provider.id] === "compensated") continue;
  await provider.compensateDraftPlacement({ receipt: attempt.receipts[provider.id], idempotency_key: attempt.idempotency_key }, { container: scope }); states[provider.id] = "compensated";
  attempt = await advanceDraftAttempt(scope, attempt, { confirmation_input: { ...attempt.confirmation_input, receipt_states: { ...states } } });
 }
 await advanceDraftAttempt(scope, attempt, { state: "canceled" });
}
export async function commitDraftPlacement(scope: MedusaContainer, attemptId: string, orderId: string) {
 let attempt = await storedDraftAttempt(scope, attemptId); const verified = await verifyDraftAttempt(scope, attempt);
 if (verified.order.id !== orderId || verified.order.is_draft_order !== false) return reconcileDraftAttempt(scope, attempt, "Only this actually converted native Draft may commit its receipts");
 if (attempt.order_id && attempt.order_id !== orderId) return reconcileDraftAttempt(scope, attempt, "Draft receipt is already bound to another Order");
 if (attempt.state === "committed") return attempt;
 if (attempt.state === "canceled") throw new MedusaError(MedusaError.Types.CONFLICT, "Draft authorization was canceled");
 attempt = await advanceDraftAttempt(scope, attempt, { state: "converted", order_id: orderId }); const states = { ...(attempt.confirmation_input?.receipt_states ?? {}) };
 for (const provider of draftPlacementExtensions(scope)) {
  if (!Object.prototype.hasOwnProperty.call(attempt.receipts, provider.id) || states[provider.id] === "committed") continue;
  await provider.completeDraftPlacement({ receipt: attempt.receipts[provider.id], order_id: orderId, idempotency_key: attempt.idempotency_key }, { container: scope }); states[provider.id] = "committed";
  attempt = await advanceDraftAttempt(scope, attempt, { confirmation_input: { ...attempt.confirmation_input, receipt_states: { ...states } } });
 }
 return attempt;
}
