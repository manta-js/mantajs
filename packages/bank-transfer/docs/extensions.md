# Extensions and package entry points

Package `@b2b/bank-transfer` exports the following runtime map. Do not invent a root export or use workspace aliases; import only a subpath resolved by this map and present in the built archive. Wildcards expose implementation paths, not a blanket compatibility promise. Prefer documented workflows/provider contracts over raw model writes or HTTP-handler invocation. The `.medusa/server` layout is compiled package content, not a directory available before plugin build.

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
  },
  "./providers/*": "./.medusa/server/src/providers/*/index.js",
  "./workflows": "./.medusa/server/src/workflows/index.js"
}
```


## Preferred composition

```ts
import { bankCompleteCartWorkflow } from "@b2b/bank-transfer/workflows"
// scope is the trusted Medusa request/container, cartId is an authorized native cart.
const { result } = await bankCompleteCartWorkflow(scope).run({ input: { id: cartId } })
```

Input is `{id:string,policy?:Partial<BankPolicy>}`; policy is trusted server-owned. The workflow takes the native cart-ID lock, prepares signed intent, composes `completeCartWorkflow.runAsStep`, binds evidence and compensates owned changes. It adds no native checkout hook. Direct native completion bypasses these guarantees. `lib/signed-context` signing functions are privileged primitives; never expose them as a customer endpoint. Bank provider options are `instructions:string`, `context_secret?:string` validated against the host secret. Capture/refund throw because no banking operation occurred.

## Source symbol inventory

Every named export below is reachable only through a matching compiled export subpath. HTTP handlers, schema helpers, raw services and recovery internals are listed for exhaustiveness, **not** recommended extension APIs. Migration classes, model declarations and remote-link defaults are implementation details; models/links are catalogued in [data](data.md). Type declarations follow the built archive; inferred/`any` signatures retain their source limits.

| Source subpath | Named exports |
| --- | --- |
| `lib/bank-transfer` | `bankSettingsSchema`, `BankSettings`, `bankPolicySchema`, `BankPolicy`, `bankSnapshotSchema`, `BankSnapshot`, `isBankProvider`, `bankService`, `nativeOrder`, `latestProof`, `getBankSettings`, `saveBankSettings`, `commercialDigest`, `nativeCart`, `getPersonalResource`, `uploadBankProof`, `getBankProof`, `listBankTransferProofs`, `downloadBankProof`, `prepareBankSubmission`, `completeBankSubmission`, `removeBankSubmission`, `reviewBankTransfer`, `getBankTransferState`, `BankTransferProjection`, `getBankTransferProjections`, `listResourceProofs`, `prepareCartBankIntent`, `bindCartBankIntent`, `compensateCartBankBinding`, `ensurePersonalOrderSubmission` |
| `lib/cart-payment` | `createBankCartPaymentSession` |
| `lib/complete-route` | `completeBankCart` |
| `lib/fulfillment-gate` | `bankFulfillmentGate` |
| `lib/money` | `digits`, `minor`, `major` |
| `lib/provider-data` | `bankProviderData`, `signBankContext` |
| `lib/receipts` | `recordBankReceipt` |
| `lib/routes` | `adminSettings`, `updateSettings`, `storeSettings`, `storeOrder`, `adminOrder`, `storeCart`, `storeUpload`, `storeDownload`, `adminDownload`, `storePaymentSession`, `adminList`, `adminReview`, `adminReceipt` |
| `lib/signed-context` | `BankContext`, `signBankContext`, `verifyBankContext` |
| `workflows/complete-bank-cart` | `bankCompleteCartWorkflow` |
| `workflows/index` | `bankCompleteCartWorkflow` |
| `modules/bank-transfer/index` | `BANK_TRANSFER`, `default` |
| `modules/bank-transfer/service` | `BankTransferService`, `default` |
| `providers/bank-transfer/index` | `default` |
| `providers/bank-transfer/service` | `BankTransferProvider`, `default` |

## Input schemas and types

These source-derived declarations specify validation bounds and type names. Implementation imports are shown as declaration context; consumer imports use the package subpaths above.

### lib/signed-context.ts

```ts
import { createHmac, timingSafeEqual } from "node:crypto";
import { MedusaError } from "@medusajs/framework/utils";
export type BankContext = {
  resource_id: string;
  amount: string;
  currency_code: string;
  instructions: string;
  signature: string;
};
const body = (c: Omit<BankContext, "signature">) =>
  JSON.stringify([
    "medusa-bank-transfer-v1",
    c.resource_id,
    c.amount,
    c.currency_code,
    c.instructions,
  ]);
```

### workflows/index.ts

```ts
export { bankCompleteCartWorkflow } from "./complete-bank-cart";
```

## Function parameter signatures

These signatures are transcribed from the exported source functions and provider methods. Return values are described by the preferred contracts above and the API/model reference; inference-only internals have no stable return-type promise. Parameter types imported by the source refer to native Medusa types or declarations in that subpath.

### `lib/bank-transfer.ts`

```ts
nativeOrder(scope: MedusaContainer, id: string)

latestProof(
  scope: MedusaContainer,
  orderId: string,
  customerId?: string,
)

getBankSettings(
  scope: MedusaContainer,
)

saveBankSettings(
  scope: MedusaContainer,
  input: unknown,
  actorId: string,
)

commercialDigest(order: any)

nativeCart(scope: MedusaContainer, id: string)

getPersonalResource(
  scope: MedusaContainer,
  type: "cart" | "order",
  id: string,
  customerId?: string,
)

uploadBankProof(
  scope: MedusaContainer,
  input: {
    resource_type: "cart" | "order";
    resource_id: string;
    customer_id: string;
    filename: string;
    content_base64: string;
  },
)

getBankProof(scope: MedusaContainer, orderId: string)

listBankTransferProofs(
  scope: MedusaContainer,
  orderId: string,
)

downloadBankProof(
  scope: MedusaContainer,
  orderId: string,
  proofId: string,
)

prepareBankSubmission(
  scope: MedusaContainer,
  input: {
    order_id: string;
    customer_id: string;
    providers: string[];
    policy?: Partial<BankPolicy>;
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

reviewBankTransfer(
  scope: MedusaContainer,
  input: {
    order_id: string;
    actor_id: string;
    action: "approve" | "reject";
    reason?: string;
  },
)

getBankTransferState(
  scope: MedusaContainer,
  orderId: string,
)

getBankTransferProjections(
  scope: MedusaContainer,
  orderIds: string[],
)

listResourceProofs(
  scope: MedusaContainer,
  type: "cart" | "order",
  id: string,
)

prepareCartBankIntent(
  scope: MedusaContainer,
  cart: any,
  policy?: Partial<BankPolicy>,
)

bindCartBankIntent(
  scope: MedusaContainer,
  orderId: string,
  cartId: string,
  allowBusiness = false,
)

compensateCartBankBinding(
  scope: MedusaContainer,
  orderId: string,
  cartId: string,
)

ensurePersonalOrderSubmission(
  scope: MedusaContainer,
  orderId: string,
)
```

### `lib/cart-payment.ts`

```ts
createBankCartPaymentSession(
  scope: MedusaContainer,
  input: {
    cart_id: string;
    customer_id: string;
    settings?: BankSettings;
    provider_id?: string;
  },
)
```

### `lib/complete-route.ts`

```ts
completeBankCart(
  req: MedusaRequest,
  res: MedusaResponse,
)
```

### `lib/fulfillment-gate.ts`

```ts
bankFulfillmentGate(req: any, _res: any, next: any)
```

### `lib/money.ts`

```ts
digits(currency: string)

minor(value: unknown, currency: string, rounded = false)
```

### `lib/provider-data.ts`

```ts
bankProviderData(
  scope: MedusaContainer,
  input: {
    resource_id: string;
    amount: number | string;
    currency_code: string;
    settings?: import("./bank-transfer").BankSettings;
  },
  _buyerData?: Record<string, unknown>,
)
```

### `lib/receipts.ts`

```ts
recordBankReceipt(
  scope: MedusaContainer,
  input: {
    order_id: string;
    actor_id: string;
    amount: number | string;
    reference: string;
    idempotency_key: string;
  },
)
```

### `lib/routes.ts`

```ts
adminSettings(req: MedusaRequest, res: MedusaResponse)

updateSettings(req: MedusaRequest, res: MedusaResponse)

storeOrder(req: MedusaRequest, res: MedusaResponse)

adminOrder(req: MedusaRequest, res: MedusaResponse)

storeCart(req: MedusaRequest, res: MedusaResponse)

storeUpload(req: MedusaRequest, res: MedusaResponse)

storePaymentSession(
  req: MedusaRequest,
  res: MedusaResponse,
)

adminList(req: MedusaRequest, res: MedusaResponse)

adminReview(req: MedusaRequest, res: MedusaResponse)

adminReceipt(req: MedusaRequest, res: MedusaResponse)
```

### `lib/signed-context.ts`

```ts
signBankContext(
  input: Omit<BankContext, "signature">,
  secret: string,
)

verifyBankContext(value: unknown, secret: string)
```

### `providers/bank-transfer/service.ts`

```ts
initiatePayment(
    input: InitiatePaymentInput,
  )

authorizePayment(
    input: AuthorizePaymentInput,
  )

getPaymentStatus(
    input: GetPaymentStatusInput,
  )

retrievePayment(
    input: RetrievePaymentInput,
  )

updatePayment(input: UpdatePaymentInput)

deletePayment(input: DeletePaymentInput)

cancelPayment(input: CancelPaymentInput)

capturePayment(
    _input: CapturePaymentInput,
  )

refundPayment(
    _input: RefundPaymentInput,
  )

getWebhookActionAndData(
    _payload: ProviderWebhookPayload["payload"],
  )
```
