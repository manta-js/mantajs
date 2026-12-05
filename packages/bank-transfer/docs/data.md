# Data, ownership and invariants

`bank_transfer_setting` stores shop settings with unique scope; `bank_transfer_proof` stores private base64 bytes, MIME, SHA256 and commercial digest bound to cart/order/customer; `bank_transfer_submission` has unique order, frozen settings/proof and pending/approved/rejected review audit; `bank_transfer_receipt` has unique request key and references native collection/payment; `bank_transfer_intent` has unique cart and binds trusted checkout intent. Native payments/captures/refunds remain the monetary authority. No native bank-account model is introduced.

Back up these facts together with referenced native resources. Plugin removal is not a financial/inventory reversal. Personal/actor/company names and audit identifiers may be personal data; the host defines lawful retention and deletion, which must preserve required financial/audit evidence. No automatic purge policy is shipped.

## entities

Declaration from `src/modules/bank-transfer/models/entities.ts`; model helpers below define stored fields/indexes, not a second native resource.

```ts
import { model } from "@medusajs/framework/utils";
export const BankTransferSetting = model.define("bank_transfer_setting", {
  id: model.id({ prefix: "bbankset" }).primaryKey(),
  scope: model.text().unique(),
  settings: model.json(),
  changed_by: model.text().nullable(),
});
export const BankTransferProof = model.define("bank_transfer_proof", {
  id: model.id({ prefix: "bbankprf" }).primaryKey(),
  resource_type: model.enum(["cart", "order"]),
  resource_id: model.text(),
  customer_id: model.text(),
  filename: model.text(),
  mime_type: model.text(),
  size: model.number(),
  content_base64: model.text(),
  sha256: model.text(),
  commercial_digest: model.text(),
});
export const BankTransferSubmission = model.define("bank_transfer_submission", {
  id: model.id({ prefix: "bbanksub" }).primaryKey(),
  order_id: model.text().unique(),
  customer_id: model.text(),
  settings: model.json(),
  status: model.enum(["pending", "approved", "rejected"]).default("pending"),
  committed: model.boolean().default(false),
  proof_id: model.text().nullable(),
  accepted_at: model.dateTime().nullable(),
  reviewed_by: model.text().nullable(),
  reviewed_at: model.dateTime().nullable(),
  review_reason: model.text().nullable(),
});
export const BankTransferReceipt = model.define("bank_transfer_receipt", {
  id: model.id({ prefix: "bankreceipt" }).primaryKey(),
  order_id: model.text(),
  request_key: model.text().unique(),
  amount: model.bigNumber(),
  currency_code: model.text(),
  reference: model.text(),
  payment_collection_id: model.text().nullable(),
  payment_id: model.text().nullable(),
  recorded_by: model.text(),
  status: model.enum(["pending", "recorded"]).default("pending"),
});

export const BankTransferIntent = model.define("bank_transfer_intent", {
  id: model.id({ prefix: "bankintent" }).primaryKey(),
  cart_id: model.text().unique(),
  customer_id: model.text(),
  settings: model.json(),
  commercial_digest: model.text(),
  proof_id: model.text().nullable(),
  order_id: model.text().nullable(),
});
```
