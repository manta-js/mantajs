# Security and trust model

Every `/admin/b2b/*` route, including mirrored native payment, fulfillment,
pricing and promotion routes, requires an authenticated User and an unscoped
RBAC context. Secret API keys are refused by this global policy. Native route
permissions remain mandatory; the global guard grants no permissions.
Mirrored native routes repeat this check at their leaf, so a scope attached by
an application's family ancestor is refused before native route authorization.

[Reference](index.md) · [API](api.md) · [Extensions](extensions.md)

The boundaries are native identity, current Company membership and durable resource attribution. A publishable key restricts the channel but is not Company authorization. A Customer member does not become a merchant. User identity and permissions remain Medusa’s.

## Checks to preserve

Company purchasing and team routes require native Customer authentication and active Buyer membership in an active Company. Routes by ID check the resource within that account; selections scope before count/pagination. Client-supplied B2B markers and arbitrary identities are refused. Personal CustomerGroups are not copied into Company terms. Explicit order contact is distinct from the signed-in person.

Admission intake and invitation acceptance precede membership and use their [own identity checks](admission.md). Pending requests grant no Company access; approval activates only the request's recorded authenticated Customer as an active Buyer, without email matching or an invitation. Employee invitation acceptance requires both its private token and the signed-in Customer's matching email. The anonymous settings/capabilities bootstrap exposes only its documented projection and still requires the native publishable key. Invitation claim requires an authenticated native bearer identity with `allowUnregistered`, derives email from its stored provider identity and creates no membership; re-login and explicit acceptance follow.

Every active Buyer of an active Company can list its team and issue, rotate or revoke pending Company invitations. Core 1.1.0-alpha.3 accepts a membership role and prevents an Employee issuer from granting Admin. See [Company roles](guides/en/company-roles.md). Mutations recheck membership under the Company row lock used by revocation. Revocation cutoffs invalidate older invitation tokens, even after a later membership regrant. Only issue/retry responses intentionally expose the fresh private token and link; lists and revoke do not. Keep these links out of logs, analytics and shared reports. The storefront removes token queries promptly and uses `no-referrer`; native Notification records containing delivery links need restricted access and retention.

Safeguards also cover native paths: direct access to assigned carts/Orders/collections, personal lists, relation expansions, completion and Draft conversion. Generic HTTP mutations of Core workflows and unguarded native cart workflows are refused ([purchase hold](#purchase-holds-and-lock-order)); dedicated routes and authorized public backend calls remain available. Adding a route, execution API or expansion requires reviewing these checks; a route or workflow name grants no universal ACL.

Backend CRUD, selection and workflow calls are privileged. Their adapter authenticates and authorizes the merchant/system, validates inputs and passes only the authenticated Customer where required. `selectCompanyOrders` and `getCompanyCommercialContext` do not do this on its behalf.

## Merchant authorization

B2B APIs use native User authentication. In the target Medusa 2.23.1 version, native authorization uses `authorize()` and its registered resources; a declarative `policies` property alone is not that check. The candidate must register/migrate its `b2b_company` and `b2b_company_group` resources, alongside native order/price_list/promotion/customer resources and required operations. Preserve the administrative privileges needed for bootstrap without inventing a production test bypass.

The `create-b2b-policies` script creates the eight CRUD policies for these two resources when the RBAC module is available; without it, it does nothing. It creates no role or grant. [Installation](installation.md) provides the catch-up command if RBAC is enabled after the initial migration and the TypeScript resource import.

The Enterprise/RBAC module and its license are optional in the application; actual operation is not claimed qualified without evidence for that profile. Verify an authorized User, a refused User and an API key with the appropriate scope. Admin authentication alone does not prove fine-grained permissions in Enterprise environments. Integrators requiring merchant isolation must define and test their policy before adoption.

## Mutations, recovery and events

Transactional uniqueness/locks protect billing, default shipping, membership pairs and attribution. Native workflows own calculations, stock, payment and compensation. The checkout boundary protects finalization and the first placement actor. Revocation during payment does not promise atomic cancellation; reconcile according to the actual PSP and workflows.

### Purchase holds and lock order

A held (`held`) or transferred (`transferred`) B2B cart refuses every buyer mutation with HTTP 409 (internal diagnostic `cart_held` or `cart_transferred`); reads (`GET`, `requireCart`) remain available. The state check is a snapshot: it protects only when read under the lock serializing the mutation. Hold, transfer, isolation and replay checks from the historical 2.23.0 campaign do not generally qualify the 2.23.1 port; see the [qualification matrix](compatibility.md). The historical native 2.23.0 HTTP-handler receipt records 409 conflict codes normalized to `invalid_state_error`; it remains historical evidence and is not a 2.23.1 execution receipt. Separately, the pinned native 2.23.1 handler retains `type:"conflict"` and sets `code:"invalid_state_error"` for Core’s MedusaError conflicts; this is the current [API contract](api.md#authentication-errors-and-concurrency). `cart_held` and `cart_transferred` remain internal diagnostics, not promised JSON codes.

| Surface | Checkpoint |
| --- | --- |
| Native mutators `addToCart`, `updateCart`, `updateLineItemInCart`, `addShippingMethodToCart`, `updateCartPromotions` | `validate` hook, executed after native acquisition of the `cart_id` lock. Only carts linked by CartContext or marked `metadata.b2b_context` are read; a B2C cart is never held. |
| Native `completeCart` (existing B2B validate hook) | Same check, unless an order already exists for the cart (replay after completion). |
| `b2b-complete-company-cart` | `b2b-checkout:{cart_id}` then raw `cart_id` locks (`executeOnSubWorkflow:true`), acquired before refresh/preparation and released in reverse order. Check in preparation. Native subworkflows (refresh, completeCart) skip their own acquisition of the same lock rather than repeating it. |
| Cart Customer attachment | Check under the workflow’s `cart_id` lock, after refusing a completed cart. |
| Core wrappers `b2b-delete-company-cart-items`, `b2b-update-company-cart-taxes`, `b2b-update-company-payment-session`, `b2b-create-company-payment-collection`, `b2b-create-company-cart-payment` | Acquire the raw `cart_id` lock, then check Buyer access, purchase state, uncompleted cart, line item, contact or payment session in a step under that lock. They then call the native workflow through `runAsStep`: as a subworkflow, it skips its own lock. Release follows native completion; on failure, native compensation runs before lock release. |
| Native `refreshCartItems` | `setPricingContext` hook, after its `cart_id` lock and before any write. Also covers mutators that compose it, including `deleteLineItems`: deletion already performed is compensated. |
| Native `updateTaxLines` | `setTaxLineContext` hook, after its `cart_id` lock and before writing taxes. It returns no context: native tax context is unchanged. |
| Store adapters `C/carts/:cart_id/...` in POST/DELETE | `requirePurchasableCart` before the workflow for a fast error without writes. For item deletion, payment, session, collection and taxes, the wrapper repeats the check under lock. |

Every extension must preserve acquisition order: `b2b-checkout:{cart_id}` → raw `cart_id` → holder-specific locks, from broadest to narrowest (for example `cart-transfer:{cart_id}` then `proposition:{id}`; Core does not acquire these holder-specific locks itself). The PostgreSQL advisory lock `b2b-cart:{cart_id}`, taken inside the module transaction, serializes CartHold transitions and cart attribution; it is always innermost. A holder placing a hold calls `holdCompanyCart` while holding `cart_id`: without it, a concurrent mutation or completion can interleave between checks and the hold write.

Wrappers are not stored: an HTTP replay starts a new execution that reacquires the lock and repeats checks. Their lock TTL is 30 s. For payment, refresh, collection and PSP session form one unit under a 120 s TTL, matching native completion. If a step fails, the whole unit is compensated, including a collection created by that call. A parent workflow composing a wrapper must itself hold `cart_id` (`executeOnSubWorkflow:true`), otherwise the composed wrapper skips its lock. A held cart can no longer be mutated or refreshed, even by its holder. A holder needing to modify it must release the hold or use a dedicated path designed with that holder.

Generic HTTP workflow boundary (`POST /admin/workflows-executions/:id/run|steps/success|steps/failure`): `guardCoreWorkflowMutation` returns 403 for trusted Core workflows, suite policy workflows and native workflows registered in the pinned Medusa 2.23.1 graph. This includes `refresh-cart-items` and `update-tax-lines`, even though their hooks also protect backend calls. Only `import-products` and `import-products-as-chunks` remain allowed among native workflows. Refusal is based on workflow ID and covers personal and Company spaces, including stored-execution continuations: use dedicated Admin routes. Backend `workflow(container).run()` calls remain the application’s or adapter’s responsibility. See [the exact runner and extension contract](native-api.md#generic-workflow-execution).

HTTP recovery contract change: operators can no longer start or continue `complete-cart` or the listed native payment workflows through the generic Admin API. These remain intact: B2C Store API (`/store/carts/:id/complete`, collection and session routes); payment webhooks running `processPayment` in-process; dedicated Core routes. Reliable recovery path: retry the dedicated route (`.../complete` in Store or Company). A new execution reacquires locks, replays `validate` and returns the Order if it already exists. Otherwise an authenticated server tool calls `retryStep` ([extensions](extensions.md)), after rereading `getCartPurchaseState` under the `cart_id` lock. This path exposes neither PSP secrets nor direct provider calls.

Known limits: native `/store/carts/*` and `/store/payment-collections/*` routes called for a B2B cart or collection are refused by `nativeGuard`. Shipping-option calculation (`.../calculate`) does not write the cart and is not blocked. `createPaymentSessions` has no native snapshot reread in this integration: any collection-specific lock would be skipped by `runAsStep`, which execution must confirm. CRUD generated by `MedusaService` (`createCartHolds`, `updateCartHolds`…) and native workflows called in backend code are trusted primitives, not exposed over HTTP. Extension server code writing a B2B cart uses `holdCompanyCart` and wrappers or hooked mutators under lock; a direct call bypasses the hold.

The native `order.placed` event relay publishes `b2b.order.placed` with a stable `event_id` for the order. Delivery is at least once depending on the provider, not exactly-once transport. Deduplicate external effects on that ID and retain an idempotency key at the provider; a nondurable local provider may lose an event on shutdown. See [operations](operations.md).

## Data, cache and inputs

B2B responses are private and no-store; added caches must distinguish B2C/Company/groups/channel and every additional restriction, then invalidate on revocation/group/address changes. Do not put Company contacts or tokens in a public cache. Do not add the private Search index to searchable Store entities. Logs redact tokens, documents, contacts and payment data.

Strict schemas limit business fields; they do not replace volume limits, rate limiting, CORS/CSRF protection, provider validation or authorization. Configure these protections in the application and its proxy. Core provides neither a universal throughput promise nor a tax-exemption mechanism.

## Minimum checks before exposure

Test an allowed Customer, a revoked Customer with an existing token, a third party and another Company’s ID on lists/details/mutations/exports/payments, then native paths and generic workflows. Test a restricted merchant User in the announced RBAC profile. Check unknown bodies, forged IDs, inconsistent currencies/channels, caches, retries and concurrency. Results must show responses and persisted effects.

Dependency, secret and code scans are dated against the exact candidate. Static checks do not establish the absence of vulnerabilities, and old demonstration receipts do not certify this version. Missing applicable checks block qualification.

### Payments already in progress and lock durations

A hold prevents new mutations and completion covered by guards; it does not cancel an operation already in progress at a PSP. An orchestrator detaching a cart must check payment eligibility under the same `cart_id` lock before placing the hold, then recheck before irreversible effects. The commercial preparation module refuses uncanceled sessions and authorized/captured/refunded amounts; Core does not promise to neutralize a provider webhook.

Native TTLs remain execution bounds, not fencing for every external effect. Qualify provider timeouts, late webhooks, recovery and compensation before release. A fast in-process PostgreSQL/Redis test proves neither behavior beyond the TTL nor a durable multi-instance composition. Do not replace reserved Core handlers: the composition contract is described in [extensions](extensions.md).

## Scope of native Admin permissions

These modules’ merchant APIs use Core’s global `authorizeAdmin` guard. With native RBAC installed, a non-null `req.rbac_context.scope` is refused before the native guard, without clearing it or transforming the actor. A permission limited to Company A therefore grants no access to global collections, carts or another Company’s records. Merchants using these APIs need the documented global permissions. Company-restricted Admin delegation is not provided; a dedicated facade would need to check its own resources and filters. This choice does not change Buyer Company isolation in the Store. Without RBAC, authenticated merchant Users remain trusted administrators of the Medusa application.

## Cart→Draft preparation and result integrity

A journal and an existing native Order do not prove success. A non-`ready` journal with an already created Order returns HTTP 409 with preparation state `needs_recovery`, including for the same merchant with the same key; Core does not automatically finalize the operation. A `ready` journal must have a v1 server completion receipt, Company attribution, placement and, in transfer mode, a consistent terminal hold. The receipt, written atomically with `ready` after creation operations, also records initial promotion processing; it does not prohibit legitimate later modification/deletion of promotions. An older `ready` without a v1 receipt returns HTTP 409 with preparation state `needs_recovery` and receives no automatic success migration. Refusal protects against a partial result and a second purchase; it grants no repair permission. Preserve evidence, journal and hold during reconciliation. See [operations](operations.md#cartdraftpreparation-diagnose-a-partial-operation).


Candidate commerce classification for optional Bank Transfer and Documents: the application registers request-scoped server adapters only when Core and the relevant plugin exist. The normal Admin facade selects personal records; `/admin/b2b/...` selects company records. Scope predicates run before pagination/count and are reused for details/actions. Pending Company order placements never become personal records. Editable metadata, tags, query parameters and document input do not confer business attribution. These classifiers do not replace merchant/owner authorization.

Document namespaces emitted by trusted server facades (`company:`, `demo:company:` and `demo:order:`) are classified through the reserved namespace and durable Core order attribution. Order documents whose source is missing remain outside both classified segments. Generic application namespaces remain personal unless the host supplies an explicit business classifier. The optional adapters require no schema migration; standalone plugin installations do not load Core. This private candidate still requires connected integration qualification.
