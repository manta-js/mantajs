import { defineRouteConfig } from "@medusajs/admin-sdk";
import { Representatives } from "../../../components/representatives";
export default Representatives;
export const config = defineRouteConfig({
  label: "Sales representatives",
  rank: 20,
});
export const handle = { breadcrumb: () => "Sales representatives" };
