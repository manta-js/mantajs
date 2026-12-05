import { defineRouteConfig } from "@medusajs/admin-sdk";
import { NegotiationList } from "../../../shared/public";
const Page = () => {
  return <NegotiationList kind="quote-requests" />;
};
export default Page;
export const config = defineRouteConfig({ label: "Quote requests", rank: 11 });
export const handle = { breadcrumb: () => "Quote requests" };
