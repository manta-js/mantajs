# Public extensions and workflows

`@b2b/purchase-rules/extensions` exports `purchaseRulesExtension(): B2BExtension`. The plugin workflow-discovery bootstrap registers it automatically with Core after module construction, before workflow execution or HTTP requests. Manual registration is intended only for a custom composition that does not install the plugin. The stable extension ID is `purchase-rules.minimum`. Missing registered dependencies fail closed.

The validator handles only operation `cart.complete` and commerce_type `b2b`. It reloads native cart totals and durable Core Company attribution, evaluates current policies and throws MedusaError NOT_ALLOWED with code `purchase_minimum_not_met` when insufficient. It never converts, locks, transfers or freezes the cart, and ignores order.create/draft.create/B2C. It is read-only and can run more than once safely. Authentication and cart serialization remain Core/native orchestration responsibilities.

```ts
import { evaluatePurchaseMinimumWorkflow, setPurchaseMinimumWorkflow }
  from "@b2b/purchase-rules/workflows";

const { result } = await evaluatePurchaseMinimumWorkflow(container).run({
  input: { company_id: companyId, cart_id: cartId },
});
```

`setPurchaseMinimumWorkflow` accepts WriteMinimumInput (scope, scope_id, currency_code, nullable amount, expected_version, reason, request_key, actor_id, optional actor_type). actor_type defaults to user for existing callers. User IDs must identify an existing native merchant User; api-key IDs must identify an active native secret key. It is a **privileged backend operation**: the caller must authenticate the actual User or secret API key and authorize policy modification first. Derive actor_type/id from trusted authentication context; do not assign an API key its created_by User. Do not pass arbitrary Store bodies to it or treat actor_id as a bearer credential. Its row is the retained audit; a downstream failure does not undo an approved merchant decision. Retry the same request_key/input to retrieve its original result.

`evaluatePurchaseMinimumWorkflow` is also a privileged backend facade, not a customer authorization boundary; authorize the caller before exposing its result. The Store endpoint performs that boundary using Core. Internal service CRUD, module model internals and migration names are not supported customer API surfaces. The module service has the native generated list/retrieve methods for trusted orchestration, with no supported deletion contract.

No new events or provider APIs are added. Native Core purchase hooks continue to compose other extensions. Separate extensions may add independent quantity rules; no extension may grant access denied by Core or make cart approval equal to Sales Proposal acceptance.


Backend API-key example (after authentication and authorization by the host):

```ts
const { result } = await setPurchaseMinimumWorkflow(container).run({
  input: {
    scope: "shop", scope_id: "default", currency_code: "eur", amount: "100",
    expected_version: 0, reason: "Integration setup", request_key: requestKey,
    actor_type: "api-key", actor_id: authenticatedApiKeyId,
  },
});
```

An ID is still not a credential. Never expose this workflow as a generic HTTP execution endpoint with client-controlled actor fields; the dedicated Admin handler derives them itself. Key validity is checked again when the write runs, before either a new version or an idempotent replay is returned. The plugin's internal authorizePurchaseRulesAdmin adapter preserves native policy metadata and forwards the unchanged auth context to native RBAC after validating the actor; it must follow native authenticate middleware and is not a replacement token verifier.

## Evaluation types and amount semantics

The pure `evaluateMinimum`/`merchandiseAmount` helpers in `lib/policy` are useful for trusted tests and adapters; the HTTP/workflow boundary remains the recommended integration. MinimumEvaluation contains allowed:boolean, currency_code:string, merchandise_amount/minimum_amount/missing_amount as decimal strings, source=shop|company|cart|none, policy_version:number|null, basis=merchandise_after_discounts_excluding_tax_shipping. `merchandiseAmount` prefers native raw_item_total/raw_item_tax_total and subtracts item_tax_total from item_total and refuses tax greater than total, missing/malformed values, nonfinite numbers or negative amounts. It does not add shipping or taxes back into the basis. Native totals retain their native decimal precision, including long trailing fractional zeros and scientific notation; the merchant policy input limit of 12 fractional places does not apply to computed totals. Unsafe JavaScript numbers are still refused; use exact native raw values or decimal strings.

Evaluation selects the last non-null override in shop→company→cart order; the Cart override additionally matches company_id. A zero override is selected and disables the inherited minimum. Missing policies or all-null amounts yield source=none/minimum0/policy_version=null. No effective policy is not an authorization grant. Company membership and cart attribution checks must precede any Customer-facing evaluation.

The write schema requires expected_version in0..2147483646, reason trimmed1..1000, request_key1..150 with letters/digits/underscore/dot/colon/hyphen, IDs1..120 with letters/digits/underscore/hyphen and lowercase three-letter currency. Decimal parsing limits canonical input to40characters and12fractional places, rejects exponent notation and unsafe numeric values above Number.MAX_SAFE_INTEGER. Prefer a decimal string. These guards are shared by trusted writes; bypassing the public HTTP body parser cannot turn an invalid number into a valid policy.
