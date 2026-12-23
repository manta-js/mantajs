import { model } from "@medusajs/framework/utils";
export const ApprovalPolicy = model.define("approval_policy", {
  id: model.id({ prefix: "apolicy" }).primaryKey(),
  company_id: model.text(),
  buyer_id: model.text(),
  currency_code: model.text(),
  mode: model
    .enum(["unlimited", "always", "per_order", "monthly"])
    .default("unlimited"),
  limit: model.bigNumber().default(0),
  version: model.number().default(1),
});
export const ApprovalBudget = model.define("approval_budget", {
  id: model.id({ prefix: "abudget" }).primaryKey(),
  company_id: model.text(),
  buyer_id: model.text(),
  currency_code: model.text(),
  period: model.text(),
  reserved: model.bigNumber().default(0),
  committed: model.bigNumber().default(0),
});
export const ApprovalReservation = model.define("approval_reservation", {
  id: model.id({ prefix: "ares" }).primaryKey(),
  budget_id: model.text(),
  idempotency_key: model.text(),
  data: model.json(),
});
export const ApprovalOutbox = model.define("approval_outbox", {
  id: model.id({ prefix: "aout" }).primaryKey(),
  event: model.text(),
  approval_id: model.text(),
  company_id: model.text(),
  buyer_id: model.text(),
  status: model.enum(["pending", "sent"]).default("pending"),
});
