import { MedusaError } from "@medusajs/framework/utils";
/** Quantities and shipping flags come from the native workflow context, never shipping-method data.
 * Refetch catalogue weights because native workflow projections differ between cart and draft paths. */
export async function liveItems(query: any, items: any[]) {
  if (!Array.isArray(items) || !items.length)
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Native shipping items required",
    );
  const physical = items.filter((i) => i.requires_shipping !== false);
  const ids = [...new Set(physical.map((i) => i.variant_id ?? i.variant?.id))];
  if (ids.some((id) => typeof id !== "string" || !id))
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "Physical shipping item requires a variant",
    );
  if (!ids.length) return items;
  const { data: variants } = await query.graph({
    entity: "variant",
    fields: [
      "id",
      "weight",
      "requires_shipping",
      "product.id",
      "product.weight",
    ],
    filters: { id: ids },
  });
  const byId = new Map(variants.map((v: any) => [v.id, v]));
  return items.map((item) => {
    if (item.requires_shipping === false) return item;
    const variant: any = byId.get(item.variant_id ?? item.variant?.id);
    if (!variant)
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Shipping variant not found",
      );
    return {
      ...item,
      requires_shipping: item.requires_shipping ?? variant.requires_shipping,
      variant,
    };
  });
}
