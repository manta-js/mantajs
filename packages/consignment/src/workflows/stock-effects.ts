import { Modules } from "@medusajs/framework/utils";
import { invalidLogistics, nativeLevel } from "../lib/logistics";
import type ConsignmentService from "../modules/consignment/service";
export const inventoryFingerprint = (l: any) =>
  JSON.stringify({
    stock: Number(l.stocked_quantity),
    reserved: Number(l.reserved_quantity),
    metadata: l.metadata || null,
    updated_at: new Date(l.updated_at).toISOString(),
  });
// Caller MUST hold the shared native inventory-item lock. A native level update
// atomically writes quantity + receipt marker; the Consignment trace is separate.
// An intervening unrelated write before an unmarked retry is ambiguous: fail closed.
export async function applyStockEffect(
  container: any,
  service: ConsignmentService,
  input: {
    key: string;
    operation_id: string;
    item: string;
    location: string;
    delta: number;
    reservedAllowance?: number;
  },
) {
  let [effect] = await service.listStockEffects({ effect_key: input.key });
  let level = await nativeLevel(container, input.item, input.location);
  if (effect?.applied) return;
  if (!effect) {
    const after = Number(level.stocked_quantity) + input.delta;
    if (
      !Number.isSafeInteger(after) ||
      after < 0 ||
      after < Number(level.reserved_quantity) - (input.reservedAllowance || 0)
    )
      throw invalidLogistics(
        "Insufficient available inventory for this movement",
      );
    effect = await service.createStockEffects({
      effect_key: input.key,
      operation_id: input.operation_id,
      evidence: {
        item: input.item,
        location: input.location,
        delta: input.delta,
        before: inventoryFingerprint(level),
        after,
      },
    });
  }
  const evidence: any = effect.evidence;
  if (
    evidence.item !== input.item ||
    evidence.location !== input.location ||
    evidence.delta !== input.delta
  )
    throw invalidLogistics("Stock effect content conflict");
  const receipts = level.metadata?.consignment_effects || {};
  if (receipts[input.key] !== effect.id) {
    if (inventoryFingerprint(level) !== evidence.before)
      throw invalidLogistics(
        "Inventory changed during recovery. Reconcile this movement before retrying; no stock was overwritten.",
      );
    await container.resolve(Modules.INVENTORY).updateInventoryLevels({
      inventory_item_id: input.item,
      location_id: input.location,
      stocked_quantity: evidence.after,
      metadata: {
        ...level.metadata,
        consignment_effects: { ...receipts, [input.key]: effect.id },
      },
    });
    level = await nativeLevel(container, input.item, input.location);
    if (level.metadata?.consignment_effects?.[input.key] !== effect.id)
      throw invalidLogistics("Native stock effect receipt is missing");
  }
  await service.updateStockEffects({ id: effect.id, applied: true });
}
