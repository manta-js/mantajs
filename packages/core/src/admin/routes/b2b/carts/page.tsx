import { PermissionGuard } from "@medusajs/dashboard/hooks";
import { CartsList } from "../../../components/carts-list";
import { defineRouteConfig } from "@medusajs/admin-sdk";
const Page = () => <PermissionGuard permission="b2b_company:read"><CartsList /></PermissionGuard>;
export default Page;
export const config = defineRouteConfig({ label: "Carts", rank: 10 });
export const handle = { breadcrumb: () => "Carts" };
