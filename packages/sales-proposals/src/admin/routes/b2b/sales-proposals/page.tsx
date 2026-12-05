import { defineRouteConfig } from "@medusajs/admin-sdk";
import { NegotiationList } from "../../../shared/public";
const Page = () => {
  return <NegotiationList kind="sales-proposals" />;
};
export default Page;
export const config = defineRouteConfig({ label: "Sales proposals", rank: 9 });
export const handle = { breadcrumb: () => "Sales proposals" };
