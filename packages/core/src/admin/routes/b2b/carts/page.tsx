import { ShoppingCart } from "@medusajs/icons";
import { getI18n } from "react-i18next";
import { PermissionGuard } from "@medusajs/dashboard/hooks";
import { CartsList } from "../../../components/carts-list";
import { defineRouteConfig } from "@medusajs/admin-sdk";
const Page = () => <PermissionGuard permission="b2b_company:read"><CartsList /></PermissionGuard>;
export default Page;
export const config = defineRouteConfig({ icon: ShoppingCart, label: "b2b.orders.carts", translationNs: "translation", permissions: ["b2b_company:read"], rank: 10 });
export const handle = { breadcrumb: () => getI18n()?.t("b2b.orders.carts", { defaultValue: "Carts" }) || "Carts" };
