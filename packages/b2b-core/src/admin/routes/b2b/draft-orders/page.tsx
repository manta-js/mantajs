import { defineRouteConfig } from "@medusajs/admin-sdk";
import { commerceScreen } from "../../../commerce/screen";

const view = commerceScreen("draftList");
const Page = () => <view.Page />;
export default Page;
export const config = defineRouteConfig({ label: "Draft Orders", rank: 8 });
export const handle = { breadcrumb: () => "Draft Orders" };
