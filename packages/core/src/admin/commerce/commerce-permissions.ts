// Generated native2.23.1 route metadata; no UI runtime imports.
import type { ComponentProps } from "react";
import type { PermissionGuard } from "@medusajs/dashboard/hooks";
type NativeHandle = Partial<Pick<ComponentProps<typeof PermissionGuard>, "permissions" | "requireAll">>;
export const commercePermissions: Record<string, NativeHandle> = {
  "orderExport": {},
  "orderDetail": {},
  "orderCreateFulfillment": {},
  "orderReceiveReturn": {},
  "orderAllocateItems": {},
  "orderCreateShipment": {},
  "orderCreateReturn": {},
  "orderCreateClaim": {},
  "orderCreateExchange": {},
  "orderCreateEdit": {},
  "orderCreateRefund": {},
  "orderEditEmail": {},
  "orderEditShippingAddress": {},
  "orderEditBillingAddress": {},
  "orderMetadata": {},
  "priceListList": {},
  "priceListCreate": {},
  "priceListDetail": {},
  "priceListEdit": {},
  "priceListConfiguration": {},
  "priceListPricesAdd": {},
  "priceListPricesEdit": {},
  "priceListMetadata": {},
  "promotionList": {},
  "promotionCreate": {},
  "promotionDetail": {},
  "promotionEditDetails": {},
  "promotionAddCampaign": {},
  "editRules": {},
  "promotionMetadata": {},
  "campaignList": {},
  "campaignCreate": {},
  "campaignDetail": {},
  "campaignEdit": {},
  "campaignConfiguration": {},
  "campaignBudgetEdit": {},
  "campaignAddPromotions": {},
  "draftList": {
    "permissions": [
      "order:read"
    ],
    "requireAll": true
  },
  "draftCreate": {
    "permissions": [
      "order:read",
      "order:create",
      "region:read",
      "sales_channel:read"
    ],
    "requireAll": true
  },
  "draftDetail": {
    "permissions": [
      "order:read"
    ],
    "requireAll": true
  },
  "draftEmail": {
    "permissions": [
      "order:read",
      "order:update"
    ],
    "requireAll": true
  },
  "draftItems": {
    "permissions": [
      "order:read",
      "order:update"
    ],
    "requireAll": true
  },
  "draftMetadata": {
    "permissions": [
      "order:read",
      "order:update"
    ],
    "requireAll": true
  },
  "draftPromotions": {
    "permissions": [
      "order:read",
      "order:update",
      "promotion:read",
      "order_change:read",
      "order_change:update"
    ],
    "requireAll": true
  },
  "draftShipping": {
    "permissions": [
      "order:read",
      "order:update",
      "shipping_option:read",
      "stock_location:read"
    ],
    "requireAll": true
  }
};
