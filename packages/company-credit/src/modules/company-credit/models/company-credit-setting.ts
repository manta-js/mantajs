import { model } from "@medusajs/framework/utils";

/** Plugin-owned feature switch; one row per key. A missing row means enabled. */
export const CompanyCreditSetting = model.define("company_credit_setting", {
  id: model.id({ prefix: "ccset" }).primaryKey(),
  key: model.text().unique(),
  enabled: model.boolean().default(true),
});
