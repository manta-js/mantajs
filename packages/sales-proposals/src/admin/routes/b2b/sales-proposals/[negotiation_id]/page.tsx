import { useTranslation } from "react-i18next";
import { PermissionGuard } from "@medusajs/dashboard/hooks";
import { NegotiationDetail } from "../../../../shared/public";
const Page = () => {
  return <PermissionGuard permission="order:read"><NegotiationDetail kind="sales-proposals" /></PermissionGuard>;
};
export default Page;
const Breadcrumb = () => { const { t } = useTranslation(); return <>{t("b2b.negotiations.salesProposal", "Sales proposal")}</>; };
export const handle = { permissions: ["order:read"], requireAll: true, breadcrumb: () => <Breadcrumb /> };
