import { nativeInitialOrderPromotions } from "../../compat/native-order-promotions";
import {
  updateCartPromotionsWorkflow,
  computeAdjustmentsForPreviewWorkflow,
  computeDraftOrderAdjustmentsWorkflow,
  listShippingOptionsForCartWorkflow,
  listShippingOptionsForCartWithPricingWorkflow,
  addOrderLineItemsWorkflow,
  createOrderEditShippingMethodWorkflow,
  updateOrderEditShippingMethodWorkflow,
  updateReturnShippingMethodWorkflow,
  updateExchangeShippingMethodWorkflow,
  updateClaimShippingMethodWorkflow,
  createAndCompleteReturnOrderWorkflow,
  fetchShippingOptionForOrderWorkflow,
} from "@medusajs/medusa/core-flows";
import {
  cartPromotionHook,
  orderPromotionHook,
  orderPricingHook,
  shippingListPricingHook,
  shippingCalculatedPricingHook,
} from "../../lib/commercial-hooks";

updateCartPromotionsWorkflow.hooks.setPromotionContext(cartPromotionHook);

for (const workflow of [
  computeAdjustmentsForPreviewWorkflow,
  nativeInitialOrderPromotions,
  computeDraftOrderAdjustmentsWorkflow,
])
  workflow.hooks.setPromotionContext(orderPromotionHook as any);

for (const workflow of [
  addOrderLineItemsWorkflow,
  createOrderEditShippingMethodWorkflow,
  updateOrderEditShippingMethodWorkflow,
  updateReturnShippingMethodWorkflow,
  updateExchangeShippingMethodWorkflow,
  updateClaimShippingMethodWorkflow,
  createAndCompleteReturnOrderWorkflow,
  fetchShippingOptionForOrderWorkflow,
])
  workflow.hooks.setPricingContext(orderPricingHook as any);
fetchShippingOptionForOrderWorkflow.hooks.setCalculatedShippingPricingContext(
  orderPricingHook as any,
);
listShippingOptionsForCartWorkflow.hooks.setPricingContext(
  shippingListPricingHook,
);
listShippingOptionsForCartWithPricingWorkflow.hooks.setCalculatedShippingPricingContext(
  shippingCalculatedPricingHook,
);
