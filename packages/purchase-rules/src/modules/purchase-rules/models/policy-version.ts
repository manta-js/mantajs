import { model } from "@medusajs/framework/utils";
/** Append-only through the public workflow: each row is also the merchant audit. */
export const PurchaseMinimumVersion = model
  .define("purchase_minimum_version", {
    id: model.id({ prefix: "pminv" }).primaryKey(),
    policy_key: model.text(),
    scope: model.enum(["shop", "company", "cart"]),
    scope_id: model.text(),
    company_id: model.text().nullable(),
    currency_code: model.text(),
    amount: model.text().nullable(),
    version: model.number(),
    reason: model.text(),
    actor_id: model.text(),
    actor_type: model.enum(["user", "api-key"]).default("user"),
    request_key: model.text().unique(),
    fingerprint: model.text(),
  })
  .indexes([
    {
      name: "IDX_purchase_minimum_key_version",
      on: ["policy_key", "version"],
      unique: true,
    },
  ]);
