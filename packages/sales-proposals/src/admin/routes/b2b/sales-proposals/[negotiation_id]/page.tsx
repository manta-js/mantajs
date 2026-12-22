import { useParams } from "react-router-dom";
import { api, type Row } from "../../../../shared/lib/api";
import { negotiationIdentity } from "../../../../shared/lib/negotiation-identity";
import { PermissionGuard } from "@medusajs/dashboard/hooks";
import { NegotiationDetail } from "../../../../shared/public";
const Page = () => {
  const { negotiation_id } = useParams();
  return <PermissionGuard permission="order:read"><NegotiationDetail key={negotiation_id} kind="sales-proposals" /></PermissionGuard>;
};
export default Page;
export const loader = ({ params }: import("react-router-dom").LoaderFunctionArgs) => api(`/admin/b2b/sales-proposals/${encodeURIComponent(params.negotiation_id!)}`);
export const handle = { permissions: ["order:read"], requireAll: true, breadcrumb: (match: import("react-router-dom").UIMatch<{ sales_proposal: Row }>) => match.loaderData?.sales_proposal ? negotiationIdentity(match.loaderData.sales_proposal).reference : "—" };
