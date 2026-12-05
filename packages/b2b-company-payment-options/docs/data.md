# Data, ownership and invariants

Current CompanyPaymentPolicy has unique company and points to versioned agreement history. Templates `(code,version)`, agreements `(company_id,version)`, catalog `(scope,version)` and overrides `(scope,version)` are unique. Order schedule has unique native order, company, accepted snapshot/signature, native total and revision. Installments are unique per schedule/code. Requests have unique request keys and native collection/session IDs. Allocations have unique movement keys and native capture/refund references. Events have unique event keys. Legacy company bank settings retain commercial policy; neutral Bank Transfer tables own new evidence.

Back up these facts together with referenced native resources. Plugin removal is not a financial/inventory reversal. Personal/actor/company names and audit identifiers may be personal data; the host defines lawful retention and deletion, which must preserve required financial/audit evidence. No automatic purge policy is shipped.

## entities

Declaration from `src/modules/b2b-company-payment-options/models/entities.ts`; model helpers below define stored fields/indexes, not a second native resource.

```ts
import type {
  CatalogMethod,
  PaymentOverride,
} from "../../../lib/effective-policy";
import type { PaymentOption } from "../../../lib/policy";
import { model } from "@medusajs/framework/utils";
export const CompanyPaymentPolicy = model.define("b2b_company_payment_policy", {
  id: model.id({ prefix: "bpaypol" }).primaryKey(),
  company_id: model.text().unique(),
  methods: model.json<PaymentOption[]>(),
  version: model.number().default(1),
});
export const PaymentTermTemplate = model
  .define("b2b_payment_term_template", {
    id: model.id({ prefix: "bpaytpl" }).primaryKey(),
    code: model.text(),
    version: model.number(),
    label: model.text(),
    terms: model.json(),
    created_by: model.text().nullable(),
  })
  .indexes([{ on: ["code", "version"], unique: true }]);
export const CompanyPaymentAgreement = model
  .define("b2b_payment_agreement", {
    id: model.id({ prefix: "bpayagr" }).primaryKey(),
    company_id: model.text(),
    version: model.number(),
    methods: model.json<PaymentOption[]>(),
    granted_by: model.text().nullable(),
  })
  .indexes([{ on: ["company_id", "version"], unique: true }]);
export const OrderPaymentSchedule = model.define("b2b_order_payment_schedule", {
  id: model.id({ prefix: "bpaysch" }).primaryKey(),
  order_id: model.text().unique(),
  company_id: model.text(),
  agreement_version: model.number(),
  snapshot: model.json(),
  signature: model.text(),
  status: model.enum(["active", "canceled"]).default("active"),
  revision: model.number().default(1),
  native_total: model.bigNumber(),
  currency_code: model.text(),
});
export const PaymentInstallment = model
  .define("b2b_payment_installment", {
    id: model.id({ prefix: "bpayins" }).primaryKey(),
    schedule_id: model.text(),
    code: model.text(),
    amount: model.bigNumber(),
    paid: model.bigNumber().default(0),
    provider_id: model.text(),
    due_event: model.text(),
    due_at: model.dateTime().nullable(),
    days: model.number().default(0),
    status: model
      .enum(["planned", "due", "partially_paid", "paid", "overdue", "canceled"])
      .default("planned"),
  })
  .indexes([{ on: ["schedule_id", "code"], unique: true }]);
export const PaymentRequest = model.define("b2b_payment_request", {
  id: model.id({ prefix: "bpayreq" }).primaryKey(),
  order_id: model.text(),
  request_key: model.text().unique(),
  amount: model.bigNumber(),
  currency_code: model.text(),
  provider_id: model.text(),
  allocation_plan: model.json<{ code: string; amount: number }[]>(),
  payment_collection_id: model.text().nullable(),
  payment_session_id: model.text().nullable(),
  status: model
    .enum(["creating", "pending", "authorized", "paid", "canceled"])
    .default("creating"),
  manual_reference: model.text().nullable(),
  created_by: model.text().nullable(),
});
export const PaymentAllocation = model.define("b2b_payment_allocation", {
  id: model.id({ prefix: "bpayalloc" }).primaryKey(),
  schedule_id: model.text(),
  installment_code: model.text(),
  movement_key: model.text().unique(),
  native_id: model.text(),
  kind: model.enum(["capture", "refund"]),
  amount: model.bigNumber(),
  payment_id: model.text(),
  payment_collection_id: model.text(),
});
export const PaymentScheduleEvent = model.define("b2b_payment_schedule_event", {
  id: model.id({ prefix: "bpayevt" }).primaryKey(),
  schedule_id: model.text(),
  event_key: model.text().unique(),
  event: model.text(),
  occurred_at: model.dateTime(),
  created_by: model.text().nullable(),
});

export const PaymentShopCatalog = model
  .define("b2b_payment_shop_catalog", {
    id: model.id({ prefix: "bpaycat" }).primaryKey(),
    scope: model.text(),
    methods: model.json<CatalogMethod[]>(),
    version: model.number().default(1),
    changed_by: model.text().nullable(),
  })
  .indexes([{ on: ["scope", "version"], unique: true }]);
export const PaymentPolicyOverride = model
  .define("b2b_payment_policy_override", {
    id: model.id({ prefix: "bpayovr" }).primaryKey(),
    scope: model.text(),
    company_id: model.text(),
    resource_id: model.text().nullable(),
    overrides: model.json<PaymentOverride[]>(),
    version: model.number().default(1),
    changed_by: model.text().nullable(),
  })
  .indexes([{ on: ["scope", "version"], unique: true }]);

export const BankTransferSetting = model.define("b2b_bank_transfer_setting", {
  id: model.id({ prefix: "bbankset" }).primaryKey(),
  scope: model.text().unique(),
  settings: model.json(),
  changed_by: model.text().nullable(),
});
```
