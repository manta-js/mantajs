import { model } from "@medusajs/framework/utils";
/** Singleton. Absence means enabled for an installed plugin. */
export const PurchaseRulesSettings = model.define("purchase_rules_settings", {
  id: model.id({ prefix: "prset" }).primaryKey(),
  enabled: model.boolean().default(true),
});
