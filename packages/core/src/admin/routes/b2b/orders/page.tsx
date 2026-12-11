import { defineRouteConfig } from "@medusajs/admin-sdk";
import { PermissionGuard } from "@medusajs/dashboard/hooks";
import { commerceScreen } from "../../../commerce/screen";
const view = commerceScreen("orderList");
const Orders = () => <PermissionGuard permission="order:read"><view.Page /></PermissionGuard>;
export default Orders;
export const config = defineRouteConfig({ label: "Orders", rank: 1 });
export const handle = { ...view.handle, permissions: ["order:read"], breadcrumb: () => "Orders", seo: () => ({ title: "Orders" }) };
