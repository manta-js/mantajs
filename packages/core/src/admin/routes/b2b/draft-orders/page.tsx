import { useTranslation } from "react-i18next";
import { defineRouteConfig } from "@medusajs/admin-sdk";
import { commerceScreen } from "../../../commerce/screen";

const view = commerceScreen("draftList");
const Page = () => <view.Page />;
export default Page;
export const config = defineRouteConfig({ label: "Draft Orders", rank: 8 });
const Breadcrumb = () => { const { t } = useTranslation(); return <>{t("draftOrders.domain")}</>; };
export const handle = { breadcrumb: () => <Breadcrumb /> };
