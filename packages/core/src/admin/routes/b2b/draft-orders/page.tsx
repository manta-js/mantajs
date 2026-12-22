import { useTranslation } from "react-i18next";
import { defineRouteConfig } from "@medusajs/admin-sdk";
import { PermissionGuard } from "@medusajs/dashboard/hooks";
import { DraftOrdersList } from "../../../components/draft-orders-list";

const Page = () => <PermissionGuard permission="order:read"><DraftOrdersList /></PermissionGuard>;
export default Page;
export const config = defineRouteConfig({ label: "draftOrders.domain", translationNs: "translation", rank: 8, permissions: ["order:read"] });
const Breadcrumb = () => { const { t } = useTranslation(); return <>{t("draftOrders.domain")}</>; };
export const handle = { permissions: ["order:read"], breadcrumb: () => <Breadcrumb /> };
