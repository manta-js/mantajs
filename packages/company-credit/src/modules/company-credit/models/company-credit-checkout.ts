import { model } from "@medusajs/framework/utils";

/**
 * One Core checkout of this plugin: id = `ccchk_` + hash(extension id, Core
 * idempotency key). `generation` grows each time a compensated checkout is
 * prepared again; ledger receipts are keyed per generation.
 */
export const CompanyCreditCheckout = model.define("company_credit_checkout", {
  id: model.id({ prefix: "ccchk" }).primaryKey(),
  request_hash: model.text(),
  account_id: model.text().index(),
  cart_id: model.text().index(),
  amount: model.bigNumber(),
  generation: model.number(),
  state: model.enum(["prepared", "completed", "compensated"]),
  hold_id: model.text(),
  hold_receipt_id: model.text(),
  consume_receipt_id: model.text().nullable(),
  order_id: model.text().nullable(),
  cancel_receipt_id: model.text().nullable(),
  cancel_generation: model.number().default(0),
});
