import assert from "node:assert/strict"
import test from "node:test"
import { bankTransferPaymentPresentation } from "../application/apps/backend/integrations/admin/bank-transfer-payment-presentation.ts"

const order = { id: "order_A", payment_collections: [{ payments: [
  { id: "pay_bank", provider_id: "pp_bank-transfer_bank" },
  { id: "pay_manual", provider_id: "pp_system_default" },
  { id: "pay_other_manual", provider_id: "pp_system_default" },
  { id: "pay_stripe", provider_id: "pp_stripe_stripe" },
] }] }
const detail = { order: { id: "order_A" }, bank_transfer: {
  order_id: "order_A", receipts: [{ payment_id: "pay_manual" }, { payment_id: "pay_foreign" }],
  payment_collections: [{ payment_sessions: [
    { id: "payses_bank", provider_id: "pp_bank-transfer_bank", status: "pending_authorization" },
    { id: "payses_card", provider_id: "pp_stripe_stripe", status: "pending_authorization" },
    { id: "payses_authorized", provider_id: "pp_bank-transfer_bank", status: "authorized" },
  ] }],
} }

test("only native Bank and durably linked manual payment IDs receive a provider annotation", () => {
  const result = bankTransferPaymentPresentation(order, detail, "Bank transfer", "Manual offline")
  assert.deepEqual(result.paymentLabels, { pay_bank: "Bank transfer", pay_manual: "Manual offline" })
  assert.deepEqual(result.handledPaymentIds, ["pay_bank"])
  assert.deepEqual(result.handledPendingSessionIds, ["payses_bank"])
  assert.equal(result.paymentLabels.pay_stripe, undefined)
  assert.equal(result.paymentLabels.pay_other_manual, undefined)
})

test("missing or stale Order projections retain all native presentation and actions", () => {
  for (const candidate of [null, { ...detail, order: { id: "order_foreign" } }, { ...detail, bank_transfer: { ...detail.bank_transfer, order_id: "order_foreign" } }]) {
    assert.deepEqual(bankTransferPaymentPresentation(order, candidate, "Bank transfer", "Manual offline"), {
      paymentLabels: {}, handledPendingSessionIds: [], handledPaymentIds: [],
    })
  }
})

test("a legacy receipt never relabels every System Default payment in its order", () => {
  const result = bankTransferPaymentPresentation(order, { ...detail, bank_transfer: { ...detail.bank_transfer, receipts: [] } }, "Bank transfer", "Manual offline")
  assert.deepEqual(result.paymentLabels, { pay_bank: "Bank transfer" })
})
