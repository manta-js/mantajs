import { model } from "@medusajs/framework/utils";

export const CompanyCreditTransaction = model
  .define("company_credit_transaction", {
    id: model.id({ prefix: "cctxn" }).primaryKey(),
    type: model.enum(["credit", "debit", "hold", "hold_release"] as const),
    amount: model.bigNumber(),
    description: model.text().nullable(),
    reference_id: model.text().nullable(),
    reference_type: model.text().nullable(),
    // A hold_release (and the debit of a consumed hold) names the exact hold it settles.
    hold_id: model.text().nullable(),
    created_by: model.text().nullable(),
    account: model.belongsTo(() => CompanyCreditAccount, { mappedBy: "transactions" }),
  })
  .indexes([{ on: ["hold_id"] }, { on: ["reference_type", "reference_id"] }]);

/** One account per company and currency. `balance` is the available amount. */
export const CompanyCreditAccount = model
  .define("company_credit_account", {
    id: model.id({ prefix: "ccacc" }).primaryKey(),
    company_id: model.text(),
    currency_code: model.text(),
    balance: model.bigNumber().default(0),
    metadata: model.json().nullable(),
    transactions: model.hasMany(() => CompanyCreditTransaction, { mappedBy: "account" }),
  })
  .indexes([{ on: ["company_id", "currency_code"], unique: true }, { on: ["company_id"] }]);
