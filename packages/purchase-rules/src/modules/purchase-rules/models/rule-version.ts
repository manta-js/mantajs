import { model } from "@medusajs/framework/utils";
export const PurchaseRuleVersion = model
  .define("purchase_rule_version", {
    id: model.id({ prefix: "prulv" }).primaryKey(),
    rule_key: model.text(),
    name: model.text(),
    kind: model.enum(["quantity", "amount"]),
    product_id: model.text().nullable(),
    variant_id: model.text().nullable(),
    currency_code: model.text().nullable(),
    audience: model.enum(["default", "all_b2b", "groups", "companies"]),
    audience_ids: model.json(),
    value: model.text().nullable(),
    version: model.number(),
    reason: model.text(),
    actor_id: model.text(),
    actor_type: model.enum(["user", "api-key"]).default("user"),
    request_key: model.text().unique(),
    fingerprint: model.text(),
  })
  .indexes([
    {
      name: "IDX_purchase_rule_key_version",
      on: ["rule_key", "version"],
      unique: true,
    },
  ]);
