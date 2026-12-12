import { model } from "@medusajs/framework/utils";
export const SalesAssignment = model
  .define("sales_assignment", {
    id: model.id({ prefix: "sassign" }).primaryKey(),
    user_id: model.text().index(),
    company_id: model.text().index(),
  })
  .indexes([{ on: ["company_id"], unique: true }]);
export const SalesFact = model.define("sales_fact", {
  state: model.enum(["prepared", "committed"]).default("committed"),
  committed_at: model.dateTime().nullable(),
  id: model.id({ prefix: "sfact" }).primaryKey(),
  name: model.text(),
  company_id: model.text().index(),
  subject_type: model.text(),
  subject_id: model.text(),
  dedupe_key: model.text().unique(),
  occurred_at: model.dateTime(),
  representatives: model.json(),
  responsible_user_id: model.text().nullable(),
  actor_id: model.text().nullable(),
  actor_type: model.text().nullable(),
  source_type: model.text().nullable(),
  source_id: model.text().nullable(),
  currency_code: model.text().nullable(),
  amount: model.text().nullable(),
  payload: model.json(),
});
export const SalesAudit = model.define("sales_audit", {
  id: model.id({ prefix: "saudit" }).primaryKey(),
  action: model.text(),
  actor_id: model.text(),
  subject_type: model.text(),
  subject_id: model.text(),
  payload: model.json(),
});
