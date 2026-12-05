# Extensions and package entry points

Package `@b2b/company-payment-options` exports the following runtime map. Do not invent a root export or use workspace aliases; import only a subpath resolved by this map and present in the built archive. Wildcards expose implementation paths, not a blanket compatibility promise. Prefer documented workflows/provider contracts over raw model writes or HTTP-handler invocation. The `.medusa/server` layout is compiled package content, not a directory available before plugin build.

```json
{
  "./package.json": "./package.json",
  "./modules/*": "./.medusa/server/src/modules/*/index.js",
  "./.medusa/server/src/modules/*": "./.medusa/server/src/modules/*/index.js",
  "./*": "./.medusa/server/src/*.js",
  "./admin": {
    "import": "./.medusa/server/src/admin/index.mjs",
    "require": "./.medusa/server/src/admin/index.js",
    "default": "./.medusa/server/src/admin/index.js"
  }
}
```


## Preferred composition

```ts
import { buildSchedule } from "@b2b/company-payment-options/lib/schedule"
import { prepareOrderSchedule, commitOrderSchedule, getOrderSchedule } from "@b2b/company-payment-options/lib/order-schedule"
import { getPaymentPolicy } from "@b2b/company-payment-options/lib/policy"
```

`buildSchedule(method,total,currency,anchorISO)` is pure. Trusted `prepareOrderSchedule(scope,{company_id,method_code,total,currency_code,anchor,policy_version?,resource_id?})` checks current policy/providers and returns signed prepared snapshot. `prepareInitialPayment(scope,orderId,prepared,customerId,paymentData)` creates exact initial collections per provider; zero due returns `{amount:0,payments:[]}`. Authorize through native primitives, convert once and persist Core context, then `commitOrderSchedule(scope,{order_id,company_id,prepared,initial_payment_collection_id?})`. Same signature repairs interrupted persistence; another signature refuses. `getOrderSchedule` returns schedule/installments/requests/totals. All binding/freshness checks remain required.

`cancelInitialPayment` voids uncaptured sessions and refuses net captured funds. `deleteOrderSchedule` removes only bookkeeping for compensation, not money or native request evidence. `createPaymentPolicyReader(scope,companyId)` is request-local memoization for projections; never reuse it across requests or confirmation. Company bank workflow subpath is `@b2b/company-payment-options/workflows/bank-cart` (there is no exported `./workflows` barrel). No custom public event is declared; subscribers consume native financial/order events. Structured terms, provider_data and grant rules are in [API](api.md) and the contracts appendix below.

## Source symbol inventory

Every named export below is reachable only through a matching compiled export subpath. HTTP handlers, schema helpers, raw services and recovery internals are listed for exhaustiveness, **not** recommended extension APIs. Migration classes, model declarations and remote-link defaults are implementation details; models/links are catalogued in [data](data.md). Type declarations follow the built archive; inferred/`any` signatures retain their source limits.

| Source subpath | Named exports |
| --- | --- |
| `lib/bank-cart-workflow` | `companyBankCartWorkflow` |
| `lib/bank-placement` | `BankCartPlacementInput`, `recordBankCartPlacement` |
| `lib/bank-routes` | `adminSettings`, `updateSettings`, `storeSettings`, `storeProofs`, `adminProofs`, `storeUpload`, `storeDownload`, `adminDownload`, `adminReview`, `storeCartProofs`, `storeCartUpload`, `storeCartDownload` |
| `lib/bank-transfer` | `bankSettingsSchema`, `BankSettings`, `isBankProvider`, `getBankSettings`, `saveBankSettings`, `validateBankOrderCompany`, `uploadBankProof`, `listBankTransferProofs`, `getBankProof`, `downloadBankProof`, `prepareBankSubmission`, `completeBankSubmission`, `removeBankSubmission`, `getBankTransferState`, `reviewBankTransfer`, `BankTransferProjection`, `getBankTransferProjections`, `bankPaymentData` |
| `lib/cart-policy` | `cartPaymentPolicy` |
| `lib/catalog-routes` | `adminPaymentCatalog`, `adminPaymentOverrides` |
| `lib/effective-policy` | `CatalogMethod`, `PaymentOverride`, `resolveEffectivePaymentOptions`, `paymentProviderData`, `installmentStatus` |
| `lib/fulfillment-policy` | `fulfillmentPaymentPolicy` |
| `lib/native-payment-guard` | `nativePaymentGuard` |
| `lib/order-schedule` | `PreparedSchedule`, `validateOrderCompany`, `prepareOrderSchedule`, `getOrderSchedule`, `commitOrderSchedule`, `deleteOrderSchedule`, `prepareInitialPayment`, `createInstallmentPaymentRequest`, `authorizeInstallmentPayment`, `reconcileOrderSchedule`, `recordManualPayment`, `recordScheduleEvent`, `refundSchedulePayment`, `cancelScheduleRequest`, `cancelOrderSchedule`, `cancelInitialPayment` |
| `lib/policy` | `paymentMethodSchema`, `paymentMethodsSchema`, `PaymentOption`, `paymentService`, `paymentPolicyLock`, `catalogMethodsSchema`, `paymentOverridesSchema`, `companyOverrideScope`, `resourceOverrideScope`, `paymentResource`, `createPaymentPolicyReader`, `getPaymentPolicy`, `getPaymentOptions`, `requirePaymentOption`, `requirePaymentProvider`, `PolicyCart`, `assertCartSessionsAllowed`, `assertCartPaymentPolicy` |
| `lib/routes` | `adminPaymentOptions`, `storePaymentOptions` |
| `lib/schedule-routes` | `storeSchedule`, `storePaymentRequest`, `storeAuthorize`, `adminSchedule`, `adminManualPayment`, `adminEvent`, `adminReconcile`, `adminRefund`, `adminCancel`, `adminCancelRequest` |
| `lib/schedule` | `dueSchema`, `installmentSchema`, `paymentTermsSchema`, `PaymentTerms`, `ScheduleMethod`, `ScheduledInstallment`, `BuiltSchedule`, `invalid`, `parseInput`, `currencyDigits`, `minorUnits`, `nativeMinorUnits`, `majorUnits`, `dueDate`, `buildSchedule`, `NativeMovement`, `allocateMovements` |
| `lib/term-templates` | `adminTermTemplates`, `resolveTemplateMethods` |
| `modules/b2b-company-payment-options/index` | `COMPANY_PAYMENT_OPTIONS`, `default` |
| `modules/b2b-company-payment-options/service` | `CompanyPaymentOptionsService`, `default` |

## Input schemas and types

These source-derived declarations specify validation bounds and type names. Implementation imports are shown as declaration context; consumer imports use the package subpaths above.

### lib/schedule.ts

```ts
import { z } from "@medusajs/framework/zod";
import {
  defaultCurrencies,
  MathBN,
  MedusaError,
} from "@medusajs/framework/utils";
export const dueSchema = z
  .object({
    event: z.enum(["confirmation", "invoice", "shipment", "fixed"]),
    days: z.number().int().min(0).max(36500).default(0),
    date: z.string().datetime({ offset: true }).optional(),
  })
  .strict()
  .superRefine((d, c) => {
    if ((d.event === "fixed") !== !!d.date)
      c.addIssue({
        code: "custom",
        message:
          "A fixed due event requires a date, other events do not accept a date",
      });
  });
const moneySchema = z.union([
  z.number().finite().nonnegative(),
  z.string().regex(/^\d+(\.\d+)?$/),
]);
export const installmentSchema = z
  .object({
    code: z.string().regex(/^[a-z][a-z0-9_]{0,49}$/),
    share: z.number().int().positive().max(1000000).optional(),
    amount: moneySchema.optional(),
    provider_id: z.string().min(1).max(200).optional(),
    due: dueSchema,
  })
  .strict()
  .superRefine((i, c) => {
    if ((i.share !== undefined) === (i.amount !== undefined))
      c.addIssue({
        code: "custom",
        message: "Specify exactly one of share or amount",
      });
  });
export const paymentTermsSchema = z
  .object({
    template_id: z.string().optional(),
    template_version: z.number().int().positive().optional(),
    confirmation: z.enum(["authorization", "commitment"]),
    release: z.enum(["paid", "commitment"]),
    installments: z.array(installmentSchema).min(1).max(120),
    currency_codes: z
      .array(z.string().regex(/^[a-z]{3}$/))
      .min(1)
      .optional(),
    min_total: moneySchema.optional(),
    max_total: moneySchema.optional(),
  })
  .strict()
  .superRefine((t, c) => {
    if (
      new Set(t.installments.map((i) => i.code)).size !== t.installments.length
    )
      c.addIssue({
        code: "custom",
        message: "Installment codes must be unique",
      });
  });
export type PaymentTerms = z.infer<typeof paymentTermsSchema>;
export type ScheduleMethod = {
  code: string;
  label: string;
  provider_id: string;
  kind: "immediate" | "deferred";
  instructions?: string;
  terms?: PaymentTerms;
};
export type ScheduledInstallment = {
  code: string;
  amount: number;
  provider_id: string;
  due_event: "confirmation" | "invoice" | "shipment" | "fixed";
  due_at: string | null;
  days: number;
};
export type BuiltSchedule = {
  currency_code: string;
  total: number;
  confirmation: "authorization" | "commitment";
  release: "paid" | "commitment";
  amount_due_now: number;
  anchor: string;
  installments: ScheduledInstallment[];
  method: ScheduleMethod;
};
```

### lib/policy.ts

```ts
import { createHash } from "node:crypto";
import { getBankSettings, isBankProvider } from "./bank-transfer";
import { resolveEffectivePaymentOptions } from "./effective-policy";
import type { MedusaContainer } from "@medusajs/framework/types";
import {
  MedusaError,
  Modules,
  ContainerRegistrationKeys,
} from "@medusajs/framework/utils";
import { z } from "@medusajs/framework/zod";
import { paymentTermsSchema } from "./schedule";
import type CompanyPaymentOptionsService from "../modules/b2b-company-payment-options/service";

const providerDataSchema = z
  .object({
    payment_method_types: z
      .array(z.enum(["card", "sepa_debit"]))
      .min(1)
      .max(2)
      .optional(),
    capture_method: z.enum(["automatic", "manual"]).optional(),
    automatic_payment_methods: z
      .object({ enabled: z.boolean() })
      .strict()
      .optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (
      data.payment_method_types?.includes("sepa_debit") &&
      data.capture_method !== "automatic"
    )
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "SEPA debit requires automatic capture",
      });
    if (
      data.payment_method_types?.length &&
      data.automatic_payment_methods?.enabled
    )
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "Choose explicit instrument types or automatic payment methods",
      });
  });
export const paymentMethodSchema = z
  .object({
    code: z.string().regex(/^[a-z][a-z0-9_]{0,49}$/),
    label: z.string().trim().min(1).max(100),
    provider_id: z.string().min(1).max(200),
    kind: z.enum(["immediate", "deferred"]),
    instructions: z.string().trim().max(2000).optional(),
    terms: paymentTermsSchema.optional(),
    provider_data: providerDataSchema.optional(),
  })
  .strict();
export const paymentMethodsSchema = z
  .array(paymentMethodSchema)
  .max(20)
  .superRefine((methods, ctx) => {
    if (new Set(methods.map((method) => method.code)).size !== methods.length)
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Payment method code must be unique",
      });
  });
export type PaymentOption = z.infer<typeof paymentMethodSchema>;
export const paymentService = (scope: MedusaContainer) =>
  scope.resolve<CompanyPaymentOptionsService>("b2b_company_payment_options");
export const paymentPolicyLock = (companyId: string) =>
  `company-payment-policy:${companyId}`;
export const catalogMethodsSchema = z
  .array(paymentMethodSchema.extend({ default_enabled: z.boolean() }))
  .max(20)
  .superRefine((methods, ctx) => {
    if (new Set(methods.map((m) => m.code)).size !== methods.length)
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Payment method code must be unique",
      });
  });
export const paymentOverridesSchema = z
  .array(
    z
      .object({ code: paymentMethodSchema.shape.code, enabled: z.boolean() })
      .strict(),
  )
  .max(20)
  .superRefine((rules, ctx) => {
    if (new Set(rules.map((r) => r.code)).size !== rules.length)
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Payment override code must be unique",
      });
  });
export const companyOverrideScope = (companyId: string) =>
  `company:${companyId}`;
export const resourceOverrideScope = (resourceId: string) =>
  `order:${resourceId}`;
```

## Function parameter signatures

These signatures are transcribed from the exported source functions and provider methods. Return values are described by the preferred contracts above and the API/model reference; inference-only internals have no stable return-type promise. Parameter types imported by the source refer to native Medusa types or declarations in that subpath.

### `lib/bank-placement.ts`

```ts
recordBankCartPlacement(
  container: MedusaContainer,
  input: BankCartPlacementInput,
)
```

### `lib/bank-routes.ts`

```ts
adminSettings(req: MedusaRequest, res: MedusaResponse)

updateSettings(req: MedusaRequest, res: MedusaResponse)

storeSettings(req: MedusaRequest, res: MedusaResponse)

storeUpload(req: MedusaRequest, res: MedusaResponse)

adminReview(req: MedusaRequest, res: MedusaResponse)

storeCartProofs(req: MedusaRequest, res: MedusaResponse)

storeCartUpload(req: MedusaRequest, res: MedusaResponse)

storeCartDownload(
  req: MedusaRequest,
  res: MedusaResponse,
)
```

### `lib/bank-transfer.ts`

```ts
getBankSettings(
  scope: MedusaContainer,
)

saveBankSettings(
  scope: MedusaContainer,
  input: unknown,
  actorId: string,
)

validateBankOrderCompany(
  scope: MedusaContainer,
  companyId: string,
  orderId: string,
  customerId?: string,
)

uploadBankProof(
  scope: MedusaContainer,
  input: {
    company_id: string;
    order_id: string;
    customer_id: string;
    filename: string;
    content_base64: string;
  },
)

listBankTransferProofs(
  scope: MedusaContainer,
  orderId: string,
)

getBankProof(scope: MedusaContainer, orderId: string)

downloadBankProof(
  scope: MedusaContainer,
  orderId: string,
  proofId: string,
)

prepareBankSubmission(
  scope: MedusaContainer,
  input: {
    company_id: string;
    order_id: string;
    customer_id: string;
    providers: string[];
    term_release?: "paid" | "commitment";
  },
)

completeBankSubmission(
  scope: MedusaContainer,
  orderId: string,
)

removeBankSubmission(
  scope: MedusaContainer,
  orderId: string,
)

getBankTransferState(
  scope: MedusaContainer,
  orderId: string,
)

reviewBankTransfer(
  scope: MedusaContainer,
  input: {
    company_id: string;
    order_id: string;
    actor_id: string;
    action: "approve" | "reject";
    reason?: string;
  },
)

getBankTransferProjections(
  scope: MedusaContainer,
  orderIds: string[],
)

bankPaymentData(
  scope: MedusaContainer,
  input: { resource_id: string; amount: number; currency_code: string },
  buyerData: Record<string, unknown>,
)
```

### `lib/cart-policy.ts`

```ts
cartPaymentPolicy(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction,
)
```

### `lib/catalog-routes.ts`

```ts
adminPaymentCatalog(
  req: MedusaRequest,
  res: MedusaResponse,
)

adminPaymentOverrides(
  req: MedusaRequest,
  res: MedusaResponse,
)
```

### `lib/effective-policy.ts`

```ts
resolveEffectivePaymentOptions(
  catalog: CatalogMethod[],
  legacy: PaymentOption[],
  company: PaymentOverride[],
  resource: PaymentOverride[],
  enabledProviders: string[],
)

paymentProviderData(
  method: PaymentOption,
  provider: string,
  buyer: Record<string, unknown> = {},
)

installmentStatus(
  i: { amount: number; paid: number; due_at?: string | Date | null },
  canceled: boolean,
  now = Date.now(),
)
```

### `lib/fulfillment-policy.ts`

```ts
fulfillmentPaymentPolicy(
  req: MedusaRequest,
  _res: MedusaResponse,
  next: MedusaNextFunction,
)
```

### `lib/native-payment-guard.ts`

```ts
nativePaymentGuard(
  req: MedusaRequest,
  res: MedusaResponse,
  next: MedusaNextFunction,
)
```

### `lib/order-schedule.ts`

```ts
validateOrderCompany(
  scope: MedusaContainer,
  companyId: string,
  orderId: string,
  actorId?: string,
)

prepareOrderSchedule(
  scope: MedusaContainer,
  input: {
    company_id: string;
    method_code: string;
    total: number | string;
    currency_code: string;
    anchor: string;
    policy_version?: number;
    resource_id?: string;
  },
)

getOrderSchedule(
  scope: MedusaContainer,
  orderId: string,
)

commitOrderSchedule(
  scope: MedusaContainer,
  input: {
    order_id: string;
    company_id: string;
    prepared: PreparedSchedule;
    initial_payment_collection_id?: string;
  },
)

deleteOrderSchedule(
  scope: MedusaContainer,
  orderId: string,
)

prepareInitialPayment(
  scope: MedusaContainer,
  orderId: string,
  prepared: PreparedSchedule,
  actorId: string,
  data: Record<string, unknown> = {},
)

createInstallmentPaymentRequest(
  scope: MedusaContainer,
  input: {
    company_id: string;
    order_id: string;
    installment_id: string;
    actor_id?: string;
    amount?: number | string;
    idempotency_key: string;
    data?: Record<string, unknown>;
  },
)

authorizeInstallmentPayment(
  scope: MedusaContainer,
  input: {
    company_id: string;
    order_id: string;
    request_id: string;
    actor_id: string;
  },
)

reconcileOrderSchedule(
  scope: MedusaContainer,
  orderId: string,
)

recordManualPayment(
  scope: MedusaContainer,
  input: {
    company_id: string;
    order_id: string;
    installment_id: string;
    actor_id: string;
    amount: number | string;
    idempotency_key: string;
    reference: string;
  },
)

recordScheduleEvent(
  scope: MedusaContainer,
  input: {
    company_id: string;
    order_id: string;
    event: "invoice" | "shipment";
    at: string;
    idempotency_key: string;
    actor_id: string;
  },
)

refundSchedulePayment(
  scope: MedusaContainer,
  input: {
    company_id: string;
    order_id: string;
    payment_id: string;
    amount: number;
    idempotency_key: string;
    actor_id: string;
  },
)

cancelScheduleRequest(
  scope: MedusaContainer,
  companyId: string,
  orderId: string,
  requestId: string,
)

cancelOrderSchedule(
  scope: MedusaContainer,
  companyId: string,
  orderId: string,
)

cancelInitialPayment(
  scope: MedusaContainer,
  orderId: string,
  requestIds?: string[],
)
```

### `lib/policy.ts`

```ts
paymentResource(
  scope: MedusaContainer,
  companyId: string,
  resourceId: string,
  draftOnly = false,
)

createPaymentPolicyReader(
  scope: MedusaContainer,
  companyId: string,
)

getPaymentPolicy(
  scope: MedusaContainer,
  companyId: string,
  resourceId?: string,
)

getPaymentOptions(
  scope: MedusaContainer,
  companyId: string,
  resourceId?: string,
)

requirePaymentOption(
  scope: MedusaContainer,
  companyId: string,
  code: string,
  resourceId?: string,
)

requirePaymentProvider(
  scope: MedusaContainer,
  companyId: string,
  providerId: unknown,
)

assertCartSessionsAllowed(
  options: PaymentOption[],
  cart: PolicyCart,
)

assertCartPaymentPolicy(
  scope: MedusaContainer,
  cart: PolicyCart,
)
```

### `lib/routes.ts`

```ts
adminPaymentOptions(
  req: MedusaRequest,
  res: MedusaResponse,
)

storePaymentOptions(
  req: MedusaRequest,
  res: MedusaResponse,
)
```

### `lib/schedule-routes.ts`

```ts
storeSchedule(req: MedusaRequest, res: MedusaResponse)

storePaymentRequest(
  req: MedusaRequest,
  res: MedusaResponse,
)

storeAuthorize(req: MedusaRequest, res: MedusaResponse)

adminSchedule(req: MedusaRequest, res: MedusaResponse)

adminManualPayment(
  req: MedusaRequest,
  res: MedusaResponse,
)

adminEvent(req: MedusaRequest, res: MedusaResponse)

adminReconcile(req: MedusaRequest, res: MedusaResponse)

adminRefund(req: MedusaRequest, res: MedusaResponse)

adminCancel(req: MedusaRequest, res: MedusaResponse)

adminCancelRequest(
  req: MedusaRequest,
  res: MedusaResponse,
)
```

### `lib/schedule.ts`

```ts
invalid(message: string)

parseInput(
  schema: T,
  input: unknown,
)

currencyDigits(currency: string)

minorUnits(value: number | string, currency: string)

nativeMinorUnits(
  value: number | string,
  currency: string,
)

majorUnits(value: bigint, currency: string)

dueDate(
  event: string,
  days: number,
  anchor: string,
  date?: string,
)

buildSchedule(
  method: ScheduleMethod,
  total: number | string,
  currency: string,
  anchor: string,
)

allocateMovements(
  installments: { code: string; amount: number }[],
  movements: NativeMovement[],
  currency = "eur",
)
```

### `lib/term-templates.ts`

```ts
adminTermTemplates(
  req: MedusaRequest,
  res: MedusaResponse,
)

resolveTemplateMethods(scope: any, methods: any[])
```
