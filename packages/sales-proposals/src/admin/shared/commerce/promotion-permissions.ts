import type { ComponentProps } from "react";
import type { PermissionGuard } from "@medusajs/dashboard/hooks";

// Same access as Medusa's draft order promotion editor.
export const draftPromotionPermissions = [
  "order:read",
  "order:update",
  "promotion:read",
  "order_change:read",
  "order_change:update",
] satisfies NonNullable<ComponentProps<typeof PermissionGuard>["permissions"]>;
