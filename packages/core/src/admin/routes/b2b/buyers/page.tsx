import { coreLabel } from "../../../i18n/core-labels";
import { defineRouteConfig } from "@medusajs/admin-sdk";
import { commerceScreen } from "../../../commerce/screen";
const view = commerceScreen("customerList");
const Page = () => <view.Page />;
export default Page;
export const config = defineRouteConfig({ label: "b2b.core.buyers", translationNs: "translation", permissions: ["customer:read"], rank: 3 });
export const handle = { ...view.handle, breadcrumb: () => coreLabel("Buyers") };
