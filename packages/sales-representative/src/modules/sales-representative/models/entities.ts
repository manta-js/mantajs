import { model } from "@medusajs/framework/utils";
export const SalesProfile = model.define("sales_profile", {
  id: model.id({ prefix: "sprof" }).primaryKey(),
  user_id: model.text().unique(),
  mode: model.enum(["open", "restricted"]).default("open"),
  active: model.boolean().default(true),
});
export const SalesAssignment = model
  .define("sales_assignment", {
    id: model.id({ prefix: "sassign" }).primaryKey(),
    user_id: model.text().index(),
    company_id: model.text().index(),
  })
  .indexes([{ on: ["user_id", "company_id"], unique: true }]);
export const SalesGroupAssignment = model
  .define("sales_group_assignment", {
    id: model.id({ prefix: "sgassign" }).primaryKey(),
    user_id: model.text().index(),
    company_group_id: model.text().index(),
  })
  .indexes([{ on: ["user_id", "company_group_id"], unique: true }]);
export const SalesSetting = model.define("sales_setting", {
  id: model.text().primaryKey(),
  assignment_mode: model.enum(["multiple", "single"]).default("multiple"),
  version: model.number().default(1),
});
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
