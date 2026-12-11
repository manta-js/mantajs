import { useTranslation } from "react-i18next";
import { PermissionGuard } from "@medusajs/dashboard/hooks";
import { defineRouteConfig } from "@medusajs/admin-sdk";
import { NegotiationList } from "../../../shared/public";
const Page = () => {
  return <PermissionGuard permission="order:read"><NegotiationList kind="sales-proposals" /></PermissionGuard>;
};
export default Page;
export const config = defineRouteConfig({ label: "Sales proposals", rank: 9 });
const Breadcrumb = () => { const { t } = useTranslation(); return <>{t("b2b.negotiations.salesProposals", "Sales proposals")}</>; };
export const handle = { permissions: ["order:read"], requireAll: true, breadcrumb: () => <Breadcrumb /> };
