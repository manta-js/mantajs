import { defineRouteConfig } from "@medusajs/admin-sdk";
import { commerceScreen } from "../../../commerce/screen";
const view = commerceScreen("customerList");
const Page = () => <view.Page />;
export default Page;
export const config = defineRouteConfig({ label: "Buyers", rank: 3 });
export const handle = { ...view.handle, breadcrumb: () => "Buyers" };
