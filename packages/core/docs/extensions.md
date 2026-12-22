# Services, functions and extensions

[Reference](index.md) · [Security](security.md) · [Data](data.md)

Use the package's public subpaths without aliases to monorepo sources. The `package.json` exports and declarations alongside compiled JavaScript define the surface actually distributed. The `/steps` and `/workflows` names are historical: several exports are ordinary async functions, not `createStep` objects composable with `runAsStep`.

## Authorization boundaries

Selection, Query and CRUD helpers are privileged backend primitives. The caller authenticates/authorizes the User or system before using them. A `customer_id` in a JSON body establishes no identity. A Company check does not automatically add restrictions by author, department or budget.

| Export from `@mantajs/core/workflows` | Contract |
| --- | --- |
| `requireCompany(scope,companyId,customerId?)` | Customer required at runtime: native existence, active Company and active Buyer, otherwise refused; returns Company. |
| `requireCart(scope,companyId,cartId,customerId?)` | Reuses requireCompany, checks attribution and currency; returns native Cart. Does not restrict access to the creator. |
| `resolveCompanyContext(scope,companyId,actor,operation?)` | Customer, User or system actor; defaults to buy, active Company. For manage, a privileged actor authorized by the caller; does not require the Company to be active for a merchant. Returns Company, actor and commercial context. |
| `pricingContext(scope,cartId?,initial?,trustedCustomer?)` | Calculation context; privileged initial data or resolution of a durable CartContext. Checks consistency/state without requiring the historical creator's membership. Does not replace checking the current HTTP actor. |
| `getCart(scope,id)` | Cart with lines/amounts/addresses/promotions/payment; grants no authorization by itself. |
| `companyAddresses(scope,companyId,shippingId?)` | Native copies of billing and selected/default/first/fallback-to-billing shipping addresses. Requires both destinations to resolve. |
| `pagination(query?)` | Validates limit 1–100 default 20, offset≥0. |
| `nativeAddress(address)` | Projection of native address fields without a foreign resource identifier. |
| `selectCompanyOrders(scope,companyId?,query?,fields?,nativeFilters?)` | Privileged non-draft selection, optional Company for merchants; intersects native filters and attributions before pagination/count; enriched `{orders,count,limit,offset}`. |
| `readCompanyOrder(scope,companyId,orderId,customerId?,fields?)` | Native non-draft detail after attribution; checks membership if Customer supplied. Omitting Customer is privileged usage. |
| `requireCompanyOrder(scope,companyId,orderId,customerId?)` | Returns OrderContext; same authorization distinction, without reading Order. |
| `selectCompanyCarts(scope,companyId,query?,nativeFilters?)` | Privileged shared selection, completed false/true/all; filters intersected before pagination/count. |
| `orderSelection(query?)` | Pagination/sorting and permitted Order filters; not an ACL. |
| `getCompanyCommercialContext(scope,companyId)` | Current `{company_id,company_group_ids,commerce_type:"b2b"}`, without authorization. |
| `withoutPersonalGroups(customer?)` | Calculation copy with empty groups; does not mutate the persisted Customer. |
| `orderCommercialContext(scope,orderId?,customer?)` | Order attribution and current groups for merchant operations; legacy draft metadata compatibility only without durable context. |
| `companyPromotionContext(context)` | Synchronous function that removes company_group_ids when it is an empty array for the native Promotion prefilter; resolves neither identity nor attribution and grants no permission. |
| `prepareCompanyOrderInput(scope,input)` | Prepares active Company, region/currency, optional Customer and addresses. Can prepare a Draft without final contact details; the final Order workflow requires contact details. |
| `getCartPurchaseState(scope,cartId)` | `CartPurchaseStateDTO` `{cart_id,state,company_id,holder_module,holder_ref}` read from the database; `open` sets the last three fields to null. The holder is internal: do not return it to Store. |
| `assertCartPurchasable(scope,cartId)` | 409 `cart_held`/`cart_transferred` outside `open`. Snapshot check: call under the `cart_id` lock serializing the mutation. |
| `requirePurchasableCart(scope,companyId,cartId,customerId?)` | requireCart then assertCartPurchasable for mutations; reads retain requireCart. |
| `holdCompanyCart(scope,{cart_id,company_id,holder_module,holder_ref,actor})` | Required entry point for placing a hold. Customer checked as active Buyer; User/system authenticated by the caller, consistent metadata. Active Company for every actor. 409 `cart_completed` if an Order exists. Then calls service `holdCart`. Caller holds the native `cart_id` lock. |
| `guardCompanyCartMutation(scope,{company_id,cart_id,customer_id,line_ids?,checkout_contact?,payment_session?})` | Wrapper guard-step checks: active Buyer, `open` state, incomplete cart (INVALID_DATA), cart lines and payment session, checkout contact if requested. `{cart_id,payment_collection_id}`. Snapshot check: run under the `cart_id` lock. |
| `assertCartPaymentSession(cart,sessionId,collectionId?)` | Session found in the authorized cart's collection, never an arbitrary ID; returns the collection. |
| `deleteCompanyCartItemsWorkflow`, `updateCompanyCartTaxesWorkflow`, `updateCompanyPaymentSessionWorkflow`, `createCompanyPaymentCollectionWorkflow`, `createCompanyCartPaymentWorkflow` | Non-stored wrappers: `cart_id` lock, guard step, native `runAsStep`, release; described below. |
| `cartHasOrder(scope,cart)` | `completed_at` or native `order_cart` link; identifies replay after completion. |
| `completeCompanyCartWorkflow`, `createCompanyOrderWorkflow`, `createCompanyDraftOrderWorkflow` | Persisted orchestrations detailed below, with exported input types. |

`@mantajs/core/steps` re-exports resource selections/checks, getCart/companyAddresses/nativeAddress/pagination and `companyOrderIds(scope,companyId?)`. The latter collects all attributed IDs in pages of 1000; it does not truncate history, but its cost grows with volume. Do not use it to build a paginated list: prefer `selectCompanyOrders` after authorization. Paginated lists must retain SQL attribution or membership predicates before count/pagination; see [operations](operations.md), which distinguishes baseline limits from later fixes.

`@mantajs/core/modules/b2b-core` exposes the Medusa module definition. Routes, hooks, links and migrations are discovered when the plugin loads; do not register them twice. `@mantajs/core/admin` exposes compiled Admin extensions. Notices in `upstream/` preserve the origin of embedded sources. Internal subpaths resolving through wildcards do not automatically constitute a stable contract.

`import "@mantajs/core/types/rbac"` loads the TypeScript augmentation of B2B resources for integrators enabling native RBAC. It does not itself load an Enterprise module, license, role or grant. The eight-policy migration script is described in [installation](installation.md).

## Public workflows

Checkout:

```ts
import { completeCompanyCartWorkflow } from "@mantajs/core/workflows";
const { result } = await completeCompanyCartWorkflow(container).run({
  input: { company_id: companyId, cart_id: cartId, customer_id: authenticatedCustomerId },
});
```

`authenticatedCustomerId` comes from the caller's authentication. The persisted `b2b-complete-company-cart` workflow locks `b2b-checkout:<cart_id>`, checks the actor, refreshes the incomplete cart, checks again, calls native completeCart, idempotently attaches the Order and records the first placement actor. The native order.placed event relay carries the B2B event; the wrapper no longer emits it directly. The creator remains provenance. Preserve this boundary and native compensation in every extension; concurrent revocation does not promise atomic cancellation of an initiated payment.

Merchant/system creation:

```ts
import { createCompanyOrderWorkflow } from "@mantajs/core/workflows";
// container belongs to the application; every ID comes from its resources.
// The calling adapter has already authorized authenticatedUserId.
const { result } = await createCompanyOrderWorkflow(container).run({
  input: {
    company_id: companyId, region_id: regionId, sales_channel_id: salesChannelId,
    email: "reception@example.test", shipping_phone: "+33000000000",
    items: [{ variant_id: variantId, quantity: 2 }],
    actor_id: authenticatedUserId, origin: "admin",
  },
});
```

`b2b-create-company-order` reuses native createOrder, attribution, native confirmation/reservations and events after attribution. `customer_id?` may identify an active member; otherwise no fictitious identity is created. `shipping_address_id?` selects a Company address. `origin` is admin/import/system according to the privileged call. The type permits `email?` for preparation, but final creation requires a valid email and shipping phone after resolution. This creation does not collect payment.

`createCompanyDraftOrderWorkflow` (`b2b-create-company-draft-order`) persists a native Draft Order, possibly empty, with Company attribution; it accepts [DraftCreate](api.md) fields and negotiated prices. Final contact details and reservations are checked at conversion. HTTP editing operations remain native Draft engine adapters.

Cart mutations under lock: each wrapper takes `{company_id,cart_id,customer_id}`, with `customer_id` from authentication. It acquires the raw `cart_id` lock, runs `guardCompanyCartMutation` in a step, calls native code through `runAsStep`, then releases the lock. A failure compensates native execution, then releases the lock.

| Workflow | Composed native operation | Additional input | Result |
| --- | --- | --- | --- |
| `b2b-delete-company-cart-items` | `deleteLineItems` (then its refresh) | `ids` | `{cart_id,payment_collection_id}` |
| `b2b-update-company-cart-taxes` | Forced `updateTaxLines` | — | `{cart_id,payment_collection_id}` |
| `b2b-update-company-payment-session` | `updatePaymentSessionClientData`, which takes no native lock | `payment_session_id`, `payment_collection_id?`, `client_data` | Native session |
| `b2b-create-company-payment-collection` | `createPaymentCollectionForCart`, only without a collection | — | Existing or newly created collection ID |
| `b2b-create-company-cart-payment` | `refreshCartItems`, `createPaymentCollectionForCart` if absent, `createPaymentSessions`; TTL 120 s | `provider_id`, `data?` | Native session |

A parent workflow composing a wrapper holds `cart_id` itself (`acquireLockStep` with `executeOnSubWorkflow:true`): when composed, the wrapper skips acquisition. These wrappers and unguarded native payment or completion workflows are refused through the generic workflow HTTP route ([security](security.md#purchase-holds-and-lock-order)).

Store registration uses `registerCompanyWorkflow` from `@mantajs/core/workflows/company-registration` and the `registerCompanyForCustomer` service. This workflow is not re-exported by the `/workflows` index. Its privileged caller must preserve authentication, strict validation, generated slug and linking only the current Customer; use [the Store route](api.md) for the normal public flow.

## Explicit recovery of an interrupted transaction

Persisted public workflows also expose `retryStep` through the native workflow object. Privileged backend checkout example after inspecting an interrupted execution:

```ts
import { Modules, TransactionHandlerType } from "@medusajs/framework/utils";

// Authorized backend script. workflowId/transactionId come from the inspected
// execution; stepId is the observed ID chosen after reconciling effects.
const engine = container.resolve(Modules.WORKFLOW_ENGINE);
const [execution] = await engine.listWorkflowExecutions({
  workflow_id: workflowId,
  transaction_id: transactionId,
});
if (!execution) throw new Error("Workflow execution not found");
const step = execution.execution?.steps?.[stepId];
if (!step || step.invoke.status !== "waiting_response")
  throw new Error("Inspect this execution before retrying its invoke handler");
await engine.retryStep({
  idempotencyKey: {
    workflowId: execution.workflow_id,
    transactionId: execution.transaction_id,
    stepId: step.id,
    action: TransactionHandlerType.INVOKE,
  },
});
```

Find the execution in **Admin → Settings → Workflows**, then read its details through `GET /admin/workflows-executions/{workflow_id}/{transaction_id}` with an authorized Admin session. Check cart/Company input data, not just the latest listed workflow. Keys in `workflow_execution.execution.steps` and their `id` field provide exact IDs; `invoke.state/status` distinguishes an interrupted invocation from a completed step. The structured form above lets the SDK construct its key without manual concatenation. Compensation (`compensate`) is not a new `invoke` call and requires separate inspection. Suspend new writes to the resource during reconciliation/retry.

Native `complete-cart` (B2C Store or a sub-workflow of `b2b-complete-company-cart`) can no longer continue through `POST /admin/workflows-executions/.../run|steps/success|steps/failure`. That path would resume after its `validate` hook without rereading a hold or transfer placed in the meantime. For a cart whose response alone is missing, retry the dedicated completion route: the new execution reacquires locks, reruns checks and returns the existing Order. For a genuinely interrupted step, use server-side `retryStep` as above. First reread `getCartPurchaseState` while holding the `cart_id` lock, and do not retry if the state is no longer `open`.

Use the corresponding workflow for merchant creation or a Draft. Preserve the transaction and initial data; do not create a new transaction to simulate recovery. A `.run` with the same `transactionId` does not suffice to restart a step left `invoking`/`waiting_response` after process termination. `retryStep` schedules native recovery: observe its processing and persisted effects before reporting success. This differs from replaying HTTP checkout when only the response was lost.

Native references: [execution inspection](https://docs.medusajs.com/learn/fundamentals/workflows/store-executions#retrieve-workflow-executions), [manual retry](https://docs.medusajs.com/learn/fundamentals/workflows/retry-failed-steps#manually-retry-a-step).

Internal steps do not become application APIs, and their key must not be built from an assumed name. Operator tooling obtains the exact key from the execution retained by the provider. Authentication, authorization, lock inspection, effect deduplication and compensation handling remain necessary; [operations](operations.md) details the procedure and its limits. Persistence does not promise automatic recovery or exactly-once effects.

## Business service

Resolve `container.resolve("b2b_core")`. Generated Medusa CRUD methods exist for the nine models (`createCompanies`, `listCompanies`, `listAndCountCompanies`, `updateCompanies`, `softDeleteCompanies`, etc.); they are not Store routes and do not validate every orchestration contract.

| Method | Business guarantee |
| --- | --- |
| `createCompanyWithBilling(data,context?)` | Company and optional billing in one transaction; `b2b.company.created`. |
| `updateCompany(companyId,data,context?)` | Update under Company lock; `b2b.company.status_changed` only on an actual status change. |
| `registerCompanyForCustomer(data)` | Company/billing and supplied Customer membership in **one** transaction; events (CRUD and business, Customer actor) only after that commit; identity must be validated beforehand. |
| `updateStoreCompanyDetails(companyId,data,context)` | Rename and patch singleton billing in one transaction. Supply a validated Store payload and the authenticated customer in the Store audit context. Rechecks the active Admin under the Company lock. |
| `saveBillingAddress(companyId,data,context?)` | Singleton billing upsert under Company lock. |
| `saveCompanyStoreAddress(companyId,data,addressId?,context?)` | Create/edit with verified ownership, unique billing and default shipping. Billing writes require an active Company Admin in the Store audit context. |
| `saveCompanyAddress(companyId,data,addressId?,context?)` | Back-office write to a Company address (verified ownership, without replacing default shipping). |
| `removeCompanyStoreAddress(companyId,addressId,context?)` | Account shipping address, without deleting billing. |
| `grantBuyer(companyId,customerId,context?)` / `revokeBuyer(...,context?)` | Locked pair; idempotent activation/revocation, event on transition only. grantBuyer alone does not establish native Customer existence and **runs no validator**: privileged backend call. The validated entry point is `grantCompanyBuyerWorkflow` (below). |
| `getCompanyGroupIds(companyId)` | Sorted IDs of current nondeleted groups, without a first-page cap. |
| `addCompaniesToGroup(groupId,companyIds,context?)` | Checks every ID before adding, deduplicates, idempotent addition. |
| `removeCompaniesFromGroup(groupId,companyIds,context?)` | Idempotent soft removal. |
| `attachCartContext(data)` | `{context,created}`; unique per cart_id, Company and creator/origin. |
| `attachOrderContext(data)` | `{context,created}`; unique per order_id, snapshot/version, optional initiator/origin and actor. |
| `holdCart({cart_id,company_id,holder_module,holder_ref})` | Trusted primitive: `HoldCartResult` `{hold,created}` under `b2b-cart:{cart_id}` lock. Checks CartContext ownership and Company existence, not active status or actor; use `holdCompanyCart`. Idempotent replay by the same holder; resumes a `released` hold. |
| `commitHold({cart_id,holder_module,holder_ref})` | `CartHoldDTO`; `pending` → `committed`, terminal and idempotent. |
| `releaseHold({cart_id,holder_module,holder_ref})` | `CartHoldDTO`; `pending` → `released`, idempotent; refused after commit (`cart_transferred`). |
| `getPurchaseState(cartId)` | `CartPurchaseStateDTO`, without writes. |

The `created` flag allows compensation of only the newly created context. Attachment methods reject a different Company and preserve the existing snapshot/actor. A direct CRUD call bypassing these methods must explicitly enforce their invariants and **emits no business event** `b2b.*` (only CRUD events `b2b_core.*`); this is not a recommended integration recipe. Provenance (`{actor?,origin?}`, type `B2BAudit`) travels **in the existing `@MedusaContext` parameter** (type `Context & B2BAudit`): argument positions are unchanged, and integrators already passing a `Context` (`transactionManager`, `manager`, `messageAggregator`…) can add `actor`/`origin`. This is a privileged backend caller declaration: the service does not authenticate it; malformed values are ignored. If omitted, the published actor is `{type:"system",id:null,unknown:true}`, origin `system`. Core Admin and Store routes pass the authenticated actor (`auth_context`).

For a hold, compensate `created:true` through `releaseHold` by the same holder, never a CRUD deletion. A different holder receives 409 for a live hold and 404 for an absent or released hold. Types `CartHoldDTO`, `HoldCartInput`, `CartHoldTransitionInput`, `HoldCartResult`, `CartPurchaseStateDTO`, `CartHoldState`, `CartPurchaseState`, `CartHoldHolder` and codes `CART_HELD`, `CART_TRANSFERRED`, `CART_HOLD_RELEASED` are exported from `@mantajs/core/workflows`. Core knows no holder module; a real holder integration (workflow, locks, compensation) still requires qualification.

## Restricted selection through an extension

```ts
import { requireCompany, selectCompanyOrders } from "@mantajs/core/workflows";
await requireCompany(req.scope, req.params.company_id, req.auth_context.actor_id);
const page = await selectCompanyOrders(req.scope, req.params.company_id, {
  ...req.query,
  customer_id: req.auth_context.actor_id,
});
res.json(page);
```

The example adds selection by the Order's native Customer; it does not mean “placement actor.” An actor-based rule must select `OrderContext.placed_by_actor_id`. Apply the same rule to details, mutations, export, payment and completion; block older, broader routes. A client-side filter or filtering after pagination distorts permissions and count. This example alone does not enable personal Orders within the shared baseline.

Departments/holdings/Company purchasing budgets need appropriate modules and links; metadata suits a simple addition without its own lifecycle. Do not change Company/attribution to conceal a visibility restriction. An Order belonging to multiple Companies simultaneously changes a central invariant and requires a different storage/recovery contract.

## Hooks and events

Core owns its context handlers for Cart create/add/update/refresh, Order creation, shipping prices, Cart/preview promotions and connected edit/return/exchange/claim calculations. Medusa does not simply accept a second handler on the same hook: reuse context functions and compose a suitable flow without duplicate registration.

Cart creation calculates promotions before durable attachment: initial context comes from already validated server metadata. Guards reject client-supplied B2B markers. Internal adapters (completeCart's orderCreated hook, Order creation promotions) require requalification with each version.

The native `order.placed` event subscriber relays `b2b.order.placed` for an attributed order, with an `event_id` stable for that Order. Wrappers no longer emit this event directly. Consumers requiring attribution listen to this relay rather than assuming another native subscriber already has every relation. The event carries Order ID, Company, initiator, actor and origin according to recorded context. Deduplicate effects by event_id: delivery is at least once depending on the provider, not exactly once; a nondurable local bus does not ensure crash recovery. Module events (`b2b_core.b2b-company.*`, addresses/buyers) feed Search among other consumers. Subscribers never provide synchronous access control. Do not send real notifications from documentation fixtures.

## `@mantajs/core/extensions` extension contract

Purpose: add a local rule that **refuses** a purchase or registration, enrich commercial pricing and promotion attributes, and listen for business events without modifying Core or occupying an already-used native hook. The contract is deliberately small; it is not a framework.

### Registration

One `B2BExtensionRegistry` per `b2b_core` module instance (`container.resolve("b2b_core").extensions`), never global. Two paths:

```ts
// medusa-config.ts — plugin options are forwarded to its b2b_core module
import { creditLimit } from "./src/b2b/credit-limit";
plugins: [{ resolve: "@mantajs/core", options: { extensions: [creditLimit] } }];

// or from code holding the container (test, application module loader)
import { registerB2BExtension } from "@mantajs/core/extensions";
registerB2BExtension(container, creditLimit);
```

Fail closed: only declared module absence (`hasRegistration("b2b_core") === false`) means “no extensions.” An error resolving a registered module (construction failure, invalid extension, broken dependency) propagates and refuses purchase/registration/activation rather than permitting it without policy.

Unique `id` (duplicates refused: `already registered`). Deterministic execution order: ascending `order` (default 0), then `id`, independently of registration order.

```ts
import type { B2BExtension } from "@mantajs/core/extensions";
export const creditLimit: B2BExtension = {
  id: "acme.credit-limit",
  order: 10,
  commercial_keys: ["acme_tier"],
  async validatePurchase(input, { container }) {
    if (input.commerce_type === "b2b" && (input.total ?? 0) > 50_000)
      throw new Error("Credit limit exceeded");
  },
  async commercialContext(input) {
    return input.company_id ? { acme_tier: "gold" } : undefined;
  },
};
```

Return `undefined` when contributing nothing (this also avoids TypeScript inferring optional properties as `undefined` in a union with `{}`).

### Guarantees

| Item | Contract |
| --- | --- |
| Inputs | Deep-frozen copies (`schema_version: 1`): mutation reaches neither Core nor the next extension. |
| `validatePurchase(input,ctx)` | Can only **refuse** (throw). Return value ignored. A `MedusaError` propagates unchanged; every other error becomes `NOT_ALLOWED` `Refused by extension "<id>": <message>`. Sequential, stops at first refusal. |
| Operations | `cart.complete` (B2B: `b2b-validate-company-checkout` step **under the lock**, after rechecking the current actor, before native completion; B2C: native `completeCart.validate` hook; the native hook also revalidates B2B with its current actor, validators remain read-only and idempotent), `order.create` and `draft.create` (after Core preparation: status, currency, ACL, addresses; before any write). |
| `validateRegistration(input,ctx)` | Same rule, before Company/Buyer writes during Store registration. |
| `validateBuyerGrant(input,ctx)` | Same rule, before activating a Buyer through the Admin buyers route or accepting an member invitation. Both use `grantCompanyBuyerWorkflow`; invitation acceptance runs it in validation-only mode before consuming the token and granting membership transactionally. Company and Customer already checked for existence. |
| `commercialContext(input,ctx)` | Scalar attributes (string, **finite** number — `NaN`/`Infinity` refused —, boolean, null, scalar arrays) **declared** in `commercial_keys`. Undeclared or Core-reserved key (including `constructor`/`prototype`): error. Two extensions cannot declare the same key (refused at registration). Called once per calculation in pricing **and** promotion paths (Cart, Order/edit, Draft), with the same input. |
| Reserved keys | `B2B_RESERVED_CONTEXT_KEYS` (`commerce_type`, `company_id`, `company_group_ids`, `customer`, `customer_id`, `region_id`, `currency_code`, `sales_channel_id`, …): cannot be declared; Core values are applied last regardless. |
| B2C | `commerce_type: "b2c"`, `company_id: null`, `company_group_ids: []`: a personal Customer never receives Company benefits, even when also a Buyer. |
| Payment | The `b2b_company_payment_options.assertCartAllowed` extension point is retained independently of the registry. |

`input.actor`/`input.origin` describe the caller as known to Core. Backend entry points (`createCompanyOrderWorkflow`, `createCompanyDraftOrderWorkflow`, service) are **privileged**: Core does not authenticate an `actor_id` received in JSON; in that case the actor can be `unknown: true`.

### Workflow hooks

For application-specific logic (only one handler per Medusa hook, therefore reserved for the final integrator): `completeCompanyCartWorkflow.hooks.validateCompanyCheckout`, `createCompanyOrderWorkflow.hooks.validateCompanyOrder`, `createCompanyDraftOrderWorkflow.hooks.validateCompanyDraft`, `registerCompanyWorkflow.hooks.validateCompanyRegistration`, `grantCompanyBuyerWorkflow.hooks.validateCompanyBuyerGrant`. Each runs after registry validators and receives **only** a frozen snapshot constructed for it: `{purchase}`, `{registration}` or `{grant}` (`purchase` is `null` for replay of an already completed cart). Workflow input and prepared data (cart_id, company_id, customer_id, lines) are never exposed: mutating the payload cannot redirect the operation. A handler refuses by throwing an error. Reusable extensions must use the composable registry.

### Buyer activation

`grantCompanyBuyerWorkflow` (`@mantajs/core/workflows`, ID `b2b-grant-company-buyer`) is the entry point used by `POST /admin/b2b/companies/:id/buyers`. Order: load the existing Company (regardless of status: a merchant can administer a suspended Company) and existing native Customer — an unknown ID is refused before any callback; then extension `validateBuyerGrant` callbacks (`B2BBuyerGrantInput` snapshot: Company, Customer/email, actor, origin, `already_active`); then the `validateCompanyBuyerGrant` hook; finally `grantBuyer` (locked, idempotent, `b2b.buyer.granted` on transition only). The route derives `actor_id` from the Admin session, never JSON (strict body `{customer_id}`); the generic `/admin/workflows/b2b-grant-company-buyer/run` API is refused. Invitation acceptance also calls this workflow with `validate_only:true` and the authenticated Customer actor: validators/hooks run without granting membership, then the admission service rechecks the invitation and active Company and consumes/grants in one transaction. See [admission](admission.md). Store registration's first immediate membership is checked through `validateRegistration` (not this workflow); direct backend calls to `grantBuyer`, `createBuyers`/`updateBuyers` remain privileged and trigger no validator.

The Admin **Create buyer** route, `POST /admin/b2b/companies/:id/buyers/create`, also reaches this grant workflow: `createCompanyBuyerWorkflow` first creates a native guest Customer through `createCustomersWorkflow`, then calls `grantCompanyBuyerWorkflow`. Its `validateBuyerGrant` callbacks and grant hook therefore run before membership activation. A refused grant triggers the native creation workflow's compensation for the newly created Customer; it does not remove a pre-existing identity. This route creates neither a password nor an invitation. Direct privileged service CRUD remains outside this validator path.

### Versioned business events

`B2BEvents` constants and `B2BEventPayloads` types. Common envelope: `event_id` (UUID per mutation, identical on each message redelivery), `schema_version: 1`, `occurred_at`, `company_id`, `resource {type,id}`, `actor`, `origin`, `action`.

| Event | Specific fields |
| --- | --- |
| `b2b.company.created` | `to.status` |
| `b2b.company.status_changed` | `from.status`, `to.status` |
| `b2b.buyer.granted` / `b2b.buyer.revoked` | `customer_id`, `from.active` (`null` if new), `to.active` |
| `b2b.company_group.company_added` / `company_removed` | `company_group_id` |
| `b2b.company_address.created` / `updated` / `deleted` | `kind` |
| `b2b.draft_order.created` | `order_id`, `customer_id`; `event_id = b2b.draft_order.created:<order_id>` |
| `b2b.order.placed` | Unchanged (`B2BOrderPlacedPayload`, `event_id = b2b.order.placed:<order_id>`). |

A replay without changes (granting an active Buyer, identical status, adding an existing Company member) emits no business event. CRUD events `b2b_core.*` are still emitted. Delivery occurs **after commit** of the transaction opened by the business method itself (including registration: Company + Buyer in one transaction); rollback of that transaction emits nothing. Limitation: if the caller supplies its own `transactionManager` in context, the native `@EmitEvents` decorator delivers events when the method returns, therefore **before** the caller's commit, and a later caller rollback does not retract them; treat the event as a signal and reread state. No outbox or exactly-once guarantee: a crash between DB commit and bus receipt can lose an event even with a durable bus; durability protects already queued messages, and a provider may redeliver. Subscribers must be idempotent by `event_id` and must not call SaaS within a Core transaction. Direct CRUD writes (`updateCompanies`, `createBuyers`…) remain privileged and emit no business event.

The extension contracts and code snippets above are the public integration reference. No standalone example application is distributed in this source repository.

## Optional native Company draft operation policies

`@mantajs/core/lib/draft-operation-policy` exports `registerDraftOperationPolicy(container,{id,run})` and the input/policy types. Registration is application-container scoped; Core imports no consumer module. Unique stable IDs determine policy order. A policy receives `{order_id,method,path,actor_id}` and `{container}` and must await its `next()` continuation, at most once. Reject with MedusaError to prevent the native operation. Register at application startup from a plugin loader. No registration preserves Core-only behavior.

Policies wrap native Company draft writes and recheck their Company binding inside the protected continuation. Proposition Management uses this extension to hold its draft adoption lease across native edits and refuse conversion/deletion of a bound draft. Middleware checks alone cannot prevent a request already in flight from writing after adoption. This public contract requires compatible Core and consumer archives tested together; it does not attest historical 0.2.0 archives contain the export.

## Generic Cart → native draft workflow

```ts
import { prepareCompanyCartDraftWorkflow } from "@mantajs/core/workflows"
const { result } = await prepareCompanyCartDraftWorkflow(container).run({
  input: { company_id, cart_id, actor_id: merchantUserId,
    mode: "copy", idempotency_key: operationKey },
})
// An intact ready replay returns this draft ID. Partial native creation refuses with needs_recovery.
```

`prepareCompanyCartDraft(scope,input)` exposes the same privileged operation as an async function. `cartDraftIdentity(input)` derives its scoped operation and reserved draft IDs; it is not an authorization grant. Never accept actor_id from an untrusted HTTP payload. The caller authenticates/authorizes the merchant or service; Core rechecks active Company, authoritative CartContext and purchase/payment state under locks. A Transfer hold is terminal after commit. The journal and native workflow are not an atomic database/storage transaction. If a native Order already exists with a non-`ready` journal, the operation returns HTTP 409 with persisted preparation state `needs_recovery`; replaying the same key does not finalize it automatically. A `ready` replay requires a server completion receipt v1, intact Company attribution and placement, and a consistent terminal transfer hold when applicable. The receipt is written atomically with `ready` after the native workflow, initial promotion handling and transfer commit. Later legitimate promotion edits/removal do not invalidate a completed preparation. A historical `ready` without that receipt refuses with HTTP 409 and persisted preparation state `needs_recovery`; no automatic migration or repair is performed. Reconcile an interrupted operation through an authorized operational procedure; do not delete/release it blindly. There is no automatic repair or journal sweeper. This capability requires no negotiation module.

The native completion validate hook now applies registered `validatePurchase` policies to B2B carts as well as personal carts, covering direct native workflow completion. The Company wrapper's validation/hook contract remains intact; a composed wrapper may revalidate inside native completion. Validators are side-effect-free preconditions, not notification or external payment triggers. Completed-cart replay does not revalidate a historical order against new rules.

### Current checkout actor and native completion

`CartContext.customer_id` and `OrderContext.customer_id` keep the historical creator. They do not identify the customer completing a shared cart. The authenticated Company wrapper persists its checked Company/Cart/current Customer envelope as the native child step input. On every child invocation, including a retry restored from persisted parent data, Core checks the current Customer is still an active Buyer under the checkout/cart locks, then scopes that actor to the native call with private async-local storage. Only `{ id: cart_id }` reaches the native workflow input. Async-local state itself does not survive a process restart. A server-generated UUID stored by the parent identifies the lock owner; distinct parent executions never share it. Before each native child invocation Core reacquires/refreshes `b2b-checkout:<cart_id>` then `cart_id` with that owner, before checking the Buyer. Lock contention refuses completion; it cannot fall back to an unlocked validation. The parent release and compensation use the same owner.

The native validation hook rechecks the Buyer and runs purchase policies with this current actor, even if the cart projection has not changed. The server callback also runs current purchase policies before invoking the child: a child hook already checkpointed by the SDK may not execute again. A fresh wrapper checkout can therefore validate three times (parent, callback, native hook); no equality of cart snapshots suppresses those policies. A policy can change independently of the cart. Validators must therefore be read-only and idempotent. The public `validateCompanyCheckout` hook still receives its independent frozen snapshot; changing that payload cannot change the persisted actor envelope. The native order attribution records this actor in `placed_by_actor_*` while retaining the historical customer separately.

Direct native completion without the private server context uses the authoritative Company binding, `customer_id: null`, and `actor: { type: "system", id: null, unknown: true }`. Cart/customer metadata, `additional_data`, and HTTP fields cannot prove a current checkout actor. Policies requiring a known Buyer must refuse this unknown actor or require the Company wrapper. An already ordered cart returns its existing order without rerunning commercial policies. A later wrapper replay preserves an existing unknown placement rather than retrospectively claiming that customer placed the order.

For privileged `prepareCompanyCartDraft` / `prepareCompanyCartDraftWorkflow`, optional `customer_id` selects an active native Customer/Buyer of the source Company; a Buyer from another Company is refused. The authenticated Admin cart-to-draft endpoint accepts the same optional field. This selection is part of the idempotency request: changing it requires a new key. With no explicit choice, the creator is retained only while still an active Buyer; otherwise the private draft uses the cart contact email with no Customer. This does not silently assign the merchant or another Buyer, change cart history, publish a proposal, or send email. Review the contact before publishing a Sales Proposal. Existing native UI keeps its current selection flow; this field is available to privileged integrations without adding a new UI picker.

The parent captures a private normalized JSON fingerprint of Core's `getCart` projection **after** the placement write. On each invocation the callback compares the current projection under both leases before entering an unfinished native child. A changed projection fails closed with `checkout_cart_changed`; it must not silently resume a native query checkpoint from an older cart. Dates and JSON-serializable number DTOs normalize through JSON, and object key order does not matter. Timestamps, nested projected fields, contact, payment state and metadata are retained. Even a legitimate payment/source change can require recovery: reconcile an interrupted native payment/order before beginning a new checkout attempt. Core does not automatically replace the persisted fingerprint or issue a new attempt on the same execution. Existing orders remain replayable and skip this commercial revalidation.

This guard covers the values read by Core's `getCart` projection, not every unprojected native relation or an arbitrary provider's external state. The SDK/module tests exercise envelope reconstruction, current policy/Buyer refusal, lease reacquisition and cart drift; they do not prove PostgreSQL/Redis restart recovery or process-kill compensation. Those require integrated qualification with the installed composition. In-flight transactions created before the private envelope/owner/fingerprint contract require explicit reconciliation; no historical Customer or metadata is promoted into a replacement proof.

## Store company selection

Import `storeCompanyId` from `@mantajs/core/extensions` in Store handlers. It reads a single `X-Manta-Company-Id` from the incoming request and rejects missing or malformed values. Check the authenticated customer's active membership, required capability and resource ownership before each operation. Keep selection request-local. Never cache a company result by URL alone or infer the active company from the last request.
