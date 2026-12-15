import { api, type Row } from "../../../../shared/lib/api";
import { negotiationIdentity } from "../../../../shared/lib/negotiation-identity";
import { PermissionGuard } from "@medusajs/dashboard/hooks";
import { NegotiationDetail } from "../../../../shared/public";
const Page = () => {
  return <PermissionGuard permission="order:read"><NegotiationDetail kind="sales-proposals" /></PermissionGuard>;
};
export default Page;
export const loader = ({ params }: import("react-router-dom").LoaderFunctionArgs) => api(`/admin/b2b/sales-proposals/${encodeURIComponent(params.negotiation_id!)}`);
export const handle = { permissions: ["order:read"], requireAll: true, breadcrumb: (match: import("react-router-dom").UIMatch<{ proposition: Row }>) => match.loaderData?.proposition ? negotiationIdentity(match.loaderData.proposition).reference : "—" };
