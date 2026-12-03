import { defineRouteConfig } from "@medusajs/admin-sdk";
export { default } from "../page";
export const config = defineRouteConfig({ label: "Companies", rank: 2 });
export const handle = {
  breadcrumb: () => "Companies",
  seo: () => ({ title: "Companies" }),
};
