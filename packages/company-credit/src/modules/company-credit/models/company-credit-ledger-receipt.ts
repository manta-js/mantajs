import { model } from "@medusajs/framework/utils";

/** Replay receipt: `cclr_` + sha256(idempotency key), bound to the request hash. */
export const CompanyCreditLedgerReceipt = model.define("company_credit_ledger_receipt", {
  id: model.id({ prefix: "cclr" }).primaryKey(),
  account_id: model.text(),
  request_hash: model.text(),
  transaction_ids: model.array(),
  compensated_at: model.dateTime().nullable(),
});
