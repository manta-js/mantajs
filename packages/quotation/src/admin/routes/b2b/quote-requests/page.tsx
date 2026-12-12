import { useTranslation } from "react-i18next";
import { PermissionGuard } from "@medusajs/dashboard/hooks";
import { defineRouteConfig } from "@medusajs/admin-sdk";
import { NegotiationList } from "../../../shared/public";
const Page = () => {
  return <PermissionGuard permission="order:read"><NegotiationList kind="quote-requests" /></PermissionGuard>;
};
export default Page;
export const config = defineRouteConfig({ label: "Quotations", rank: 11 });
const Breadcrumb = () => { const { t } = useTranslation(); return <>{t("b2b.negotiations.quoteRequests", "Quotations")}</>; };
export const handle = { permissions: ["order:read"], requireAll: true, breadcrumb: () => <Breadcrumb /> };
