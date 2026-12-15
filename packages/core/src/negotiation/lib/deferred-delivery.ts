import { MedusaError } from "@medusajs/framework/utils";
import { draftSnapshotHash, negotiatedDraftSnapshot } from "./draft-snapshot";
import { publicSnapshot } from "./policy";
export const checkoutDeliveryKey = "b2b_proposal_checkout_delivery";
export const deliveryDeferred = (p: any) => p.origin === "merchant" && p.published_snapshot?.delivery_deferred?.version === 1;
/** The negotiated merchandise stays fixed while native delivery and taxes are
 * selected at checkout. No other offer is eligible for this comparison. */
export function merchandiseSignature(native: any) {
  const snapshot = JSON.parse(JSON.stringify(publicSnapshot(native)));
  return draftSnapshotHash({ id: snapshot.id, customer_id: snapshot.customer_id, email: snapshot.email, region_id: snapshot.region_id, sales_channel_id: snapshot.sales_channel_id, currency_code: snapshot.currency_code, billing_address: snapshot.billing_address, promotions: snapshot.promotions,
    items: snapshot.items.map((item: any) => ({ id: item.id, variant_id: item.variant_id, title: item.title, quantity: item.quantity, unit_price: item.unit_price, is_tax_inclusive: item.is_tax_inclusive, adjustments: item.adjustments })) });
}
export function assertDeferredMerchandise(p: any, native: any) {
  if (!deliveryDeferred(p) || merchandiseSignature(native) !== merchandiseSignature(p.published_snapshot))
    throw new MedusaError(MedusaError.Types.CONFLICT, "The published merchandise changed; request a new offer revision");
}
export function assertCheckoutDelivery(p: any, native: any, customerId?: string, { requireReady = true }: { requireReady?: boolean } = {}) {
  assertDeferredMerchandise(p, native);
  const envelope = native.metadata?.[checkoutDeliveryKey];
  if (!envelope || envelope.proposition_id !== p.id || envelope.revision !== p.revision || envelope.company_id !== p.company_id || (customerId && envelope.customer_id !== customerId) || (requireReady && (!envelope.ready || !native.shipping_methods?.length)) || envelope.snapshot_hash !== draftSnapshotHash(negotiatedDraftSnapshot(native, p.company_id, p.id, p.revision)))
    throw new MedusaError(MedusaError.Types.CONFLICT, "Select current delivery and review the final checkout total before acceptance");
  return envelope;
}
