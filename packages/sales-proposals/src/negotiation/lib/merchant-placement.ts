import { deliveryDeferred, assertCheckoutDelivery, assertDeferredMerchandise } from "./deferred-delivery";
import { nativeNegotiatedDraft } from "./draft-purchase";
import type { MedusaContainer } from "@medusajs/framework/types";
import { MedusaError } from "@medusajs/framework/utils";
import { b2b, order } from "./context";
import { assertPropositionLease } from "./lease";
import { assertNoPendingNativeEdit } from "./pending-edit";
import { assertQuoteOpen } from "./quote-policy";
import { assertRevision, commercialSignature } from "./policy";
export const merchantPlacementKey = "b2b_merchant_proposal_placement";
export type MerchantPlacement = { actor_id: string; proposition_id: string; revision: number; draft_version: number; attempt: string; signature: string };
/** Rechecked by the native stock/conversion guards. The intent comes from
 * protected server metadata, never a request header or a buyer impersonation. */
export async function verifyMerchantPlacement(scope: MedusaContainer, p: any, intent: MerchantPlacement, { converted = false, rollback = false }: { converted?: boolean; rollback?: boolean } = {}) {
  await assertPropositionLease(p.id);
  assertRevision(p, intent.revision);
  if (p.origin !== "merchant" || p.status !== "published" || !p.published_snapshot || intent.proposition_id !== p.id)
    throw new MedusaError(MedusaError.Types.CONFLICT, "Only this published sales proposal can be converted");
  const native = await order(scope, p.draft_order_id);
  // Expiry gates a new conversion. A real converted Order or trusted native
  // compensation must still reconcile the original durable actor/snapshot.
  if (native.is_draft_order === true && !rollback) assertQuoteOpen(p);
  const stored = native.metadata?.[merchantPlacementKey];
  if (!stored || Object.keys(intent).some(key => stored[key] !== intent[key as keyof MerchantPlacement]))
    throw new MedusaError(MedusaError.Types.CONFLICT, "Resume the original merchant placement");
  const [binding] = await b2b(scope).listOrderContexts({ order_id: native.id, company_id: p.company_id }, { take: 1 });
  const company = await b2b(scope).retrieveCompany(p.company_id);
  if (!binding || binding.order_id !== native.id || binding.company_id !== p.company_id || company.status !== "active" || company.currency_code !== native.currency_code || native.customer_id !== p.published_snapshot.customer_id || native.metadata?.b2b_context?.company_id && native.metadata.b2b_context.company_id !== p.company_id)
    throw new MedusaError(MedusaError.Types.CONFLICT, "Sales proposal Company or contact changed");
  if ((!converted && native.is_draft_order !== true) || commercialSignature(native) !== intent.signature)
    throw new MedusaError(MedusaError.Types.CONFLICT, "The published native draft changed; reload the sales proposal");
  if (deliveryDeferred(p)) assertDeferredMerchandise(p, await nativeNegotiatedDraft(scope, native.id));
  if (intent.signature !== commercialSignature(p.published_snapshot)) {
    if (!deliveryDeferred(p)) throw new MedusaError(MedusaError.Types.CONFLICT, "The published native draft changed");
    assertCheckoutDelivery(p, await nativeNegotiatedDraft(scope, native.id), undefined, { requireReady: false });
  }
  await assertNoPendingNativeEdit(scope, p);
  return native;
}
