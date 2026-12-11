import { useTranslation } from "react-i18next";
import { PermissionGuard } from "@medusajs/dashboard/hooks";
import { PrintProposal } from "../../../../../shared/public";
const Page = () => {
  return <PermissionGuard permission="order:read"><PrintProposal kind="sales-proposals" /></PermissionGuard>;
};
export default Page;
const Breadcrumb = () => { const { t } = useTranslation(); return <>{t("b2b.negotiations.print", "Print")}</>; };
export const handle = { permissions: ["order:read"], requireAll: true, breadcrumb: () => <Breadcrumb /> };
