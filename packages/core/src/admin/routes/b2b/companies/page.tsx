import { coreLabel } from "../../../i18n/core-labels";
import { defineRouteConfig } from "@medusajs/admin-sdk";
export { default } from "../page";
export const config = defineRouteConfig({ label: "b2b.core.companies", translationNs: "translation", permissions: ["b2b_company:read"], rank: 2 });
export const handle = {
  breadcrumb: () => coreLabel("Companies"),
  seo: () => ({ title: coreLabel("Companies") }),
};
