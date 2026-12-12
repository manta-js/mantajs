import { useTranslation } from "react-i18next";
import { PermissionGuard } from "@medusajs/dashboard/hooks";
import { NegotiationDetail } from "../../../../shared/public";
const Page = () => {
  return <PermissionGuard permission="order:read"><NegotiationDetail kind="quote-requests" /></PermissionGuard>;
};
export default Page;
const Breadcrumb = () => { const { t } = useTranslation(); return <>{t("b2b.negotiations.quotation", "Quotation")}</>; };
export const handle = { permissions: ["order:read"], requireAll: true, breadcrumb: () => <Breadcrumb /> };
