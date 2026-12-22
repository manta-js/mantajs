import { useSalesViewTitle } from "../../../shared/components/negotiation-list";
import { PermissionGuard } from "@medusajs/dashboard/hooks";
import { defineRouteConfig } from "@medusajs/admin-sdk";
import { NegotiationList } from "../../../shared/public";
const Page = () => {
  return <PermissionGuard permission="order:read"><NegotiationList kind="sales-proposals" /></PermissionGuard>;
};
export default Page;
export const config = defineRouteConfig({ label: "b2b.negotiations.salesProposals", translationNs: "translation", rank: 9 });
const Breadcrumb = () => <>{useSalesViewTitle()}</>;
export const handle = { permissions: ["order:read"], requireAll: true, breadcrumb: () => <Breadcrumb /> };
