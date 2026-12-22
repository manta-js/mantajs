import { getI18n } from "react-i18next";
import { defineRouteConfig } from "@medusajs/admin-sdk";
import { commerceDetail } from "../../../commerce/screen";

const view = commerceDetail("campaignList");
const Page = () => <view.Page />;
export default Page;
export const loader = view.loader;
export const config = defineRouteConfig({ label: "campaigns.domain", translationNs: "translation", rank: 7, permissions: ["campaign:read"] });
export const handle = { ...view.handle, breadcrumb: () => getI18n()?.t("campaigns.domain", "Campaigns") };
