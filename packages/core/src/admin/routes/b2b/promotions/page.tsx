import { defineRouteConfig } from "@medusajs/admin-sdk";
import { commerceDetail } from "../../../commerce/screen";

const view = commerceDetail("promotionList");
const Page = () => <view.Page />;
export default Page;
export const loader = view.loader;
export const config = defineRouteConfig({ label: "Promotions", rank: 6, permissions: ["promotion:read"] });
export const handle = { ...view.handle, breadcrumb: () => "Promotions" };
