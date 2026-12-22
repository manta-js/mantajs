import type { MedusaContainer } from "@medusajs/framework/types";
import { ComputedActions, Modules } from "@medusajs/framework/utils";
import { query } from "./context";
import { orderPromotionHook } from "@mantajs/core/lib/commercial-hooks";

/** Refresh shipping adjustments after confirmed calculated-shipping repricing.
 * The native draft workflow already stages shipping adjustments in Medusa2.25.1;
 * this final pass must use the same authoritative audience and extension context,
 * rather than replacing those adjustments with a context-free calculation. */
export async function refreshShippingPromotions(
  scope: MedusaContainer,
  orderId: string,
) {
  const {
    data: [order],
  } = await query(scope).graph({
    entity: "order",
    filters: { id: orderId },
    fields: [
      "id",
      "version",
      "metadata",
      "currency_code",
      "subtotal",
      "total",
      "item_subtotal",
      "item_total",
      "region_id",
      "sales_channel_id",
      "email",
      "region.*",
      "customer.*",
      "customer.groups.*",
      "shipping_address.*",
      "items.*",
      "items.product.id",
      "items.product.collection_id",
      "items.product.categories.id",
      "items.product.tags.id",
      "items.product.type_id",
      "items.adjustments.*",
      "items.tax_lines.*",
      "shipping_methods.*",
      "shipping_methods.subtotal",
      "items.subtotal",
      "shipping_methods.shipping_option.shipping_option_type_id",
      "shipping_methods.adjustments.*",
      "shipping_methods.tax_lines.*",
      "promotions.id",
      "promotions.code",
    ],
  });
  const codes = (order.promotions ?? []).map((p: any) => p.code);
  const promotionContext = (
    await orderPromotionHook({ order }, { container: scope })
  ).output;
  const actions = await scope.resolve(Modules.PROMOTION).computeActions(codes, {
    ...order,
    ...promotionContext,
    ...(promotionContext.company_id
      ? { company: { id: promotionContext.company_id } }
      : {}),
  } as any);
  const shippingActions = actions.filter(
    (action: any) =>
      action.action === ComputedActions.ADD_SHIPPING_METHOD_ADJUSTMENT,
  );
  const { data: applied } = shippingActions.length
    ? await query(scope).graph({
        entity: "promotion",
        fields: ["id", "code"],
        filters: { code: shippingActions.map((a: any) => a.code) },
      })
    : { data: [] };
  const promotions = new Map(applied.map((p: any) => [p.code, p.id]));
  const adjustments: any[] = shippingActions.map((action: any) => ({
    id: (order.shipping_methods ?? [])
      .find((m: any) => m.id === action.shipping_method_id)
      ?.adjustments?.find(
        (a: any) => a.code === action.code && a.version === order.version,
      )?.id,
    version: order.version,
    shipping_method_id: action.shipping_method_id,
    code: action.code,
    amount: action.amount,
    promotion_id: promotions.get(action.code),
  }));
  for (const method of order.shipping_methods ?? [])
    for (const adjustment of method.adjustments ?? [])
      if (!adjustment.code)
        adjustments.push({
          id: adjustment.id,
          shipping_method_id: method.id,
          amount: adjustment.amount,
        });
  await scope
    .resolve(Modules.ORDER)
    .setOrderShippingMethodAdjustments(orderId, adjustments);
}
