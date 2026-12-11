import { defineRouteConfig } from "@medusajs/admin-sdk";
import { commerceScreen } from "../../../commerce/screen";

const view = commerceScreen("priceListList");
const Page = () => <view.Page />;
export default Page;
export const config = defineRouteConfig({ label: "Price Lists", rank: 5, permissions: ["price_list:read"] });
export const handle = { ...view.handle, breadcrumb: () => "Price Lists" };
