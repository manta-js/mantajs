import { CartsList } from "../../../components/carts-list";
import { defineRouteConfig } from "@medusajs/admin-sdk";
export default CartsList;
export const config = defineRouteConfig({ label: "Carts", rank: 10 });
export const handle = { breadcrumb: () => "Carts" };
