# HTTP API

This facade enables the customer origin in the shared engine; Core serves the common routes and this facade serves its global list/detail/print routes. A facade does not shadow another copy of the route or register a second controller. Authentication is merchant User for Admin, Customer plus active Company membership for Store.

Admin list: `GET /admin/b2b/quote-requests`. Query supports offset (>=0), limit (1..100), q, company_id, order (`created_at` or `-created_at`), status, stage and expected_actor (`merchant`/`customer`). Response includes propositions plus the named collection, count, offset and limit. Detail and print projection: append `/:id` and `/:id/print`. The print endpoint returns the published snapshot as JSON; it is not itself a server-side PDF generator.

Company-scoped compatibility API roots are `/admin/b2b/companies/:company_id/quotes` and `/store/b2b/companies/:company_id/quotes`, with legacy `/propositions` aliases. Detail IDs use the existing negotiation ID. Store lists only customer-visible stages and enabled origins. Collection reads may include both origins if both facades are installed; use each record's origin. Missing features refuse their records and initiation rather than bypassing the capability boundary.

POST to the Store quotes collection requests a quotation; use the shared engine cart-transfer API for an explicit transfer/hold rather than assuming every quote copy freezes the cart. A cart transfer uses cart_id, intent=quote, expected_fingerprint, an Idempotency-Key according to the shared engine contract, and an optional message. Inspect its preview first.

The shared detail actions include publish, withdraw, cancel (customer-origin RFQ only), request-change, confirm, reject, messages, followup, followup-journal and notes on their existing company-scoped routes. Input revision/version is required where the action mutates a concurrent commercial revision; do not guess it. The installed shared engine API reference supplies the complete route/body inventory.

Errors: 401 missing authentication; 403 missing Company rights or disabled initiation; 404 missing/wrong Company/uninstalled feature record; 409 stale revision, busy cart, pending native edit or transfer conflict; 400 invalid fields and inherited business validations, including some expired-offer refusals. Native editor routes are restricted to the bound negotiation/draft and expected revision. Confirmation is the supported conversion path.


## Shared contract, identity and versions

The facade ships its global business list/detail/print routes. Core supplies the common company-scoped and native negotiation APIs. Its installed `docs/negotiation/api.md`, `reference.md`, `documents.md` and `delivery.md` are the detailed offline references. Loading both facades must not register a second engine, duplicate route handlers or independent persistence.

Admin accepts a native User session/bearer and current native policies. Although the engine authentication middleware advertises api-key, the Core source authorization helper requires a User: native secret keys are refused in the complete commercial chain. Company-scoped requests recheck the source Company; global helpers require an unscoped native RBAC context. No User.metadata Company ACL or delegated Company merchant role is supplied. Store requires authenticated Customer plus current active Buyer membership of the active Company, matching source binding and a publishable key where required by the host. A previously valid session does not preserve access after revocation.

The Admin collection defaults limit=20 and offset=0. q<=200; limit1..100; order is created_at or -created_at; stage is negotiation, ordered or closed. This collection filters by its facade origin. The legacy Company collections retain their existing capped collection contract; do not assume the same pagination as the global tables. GET quotes routes are aliases of propositions and preserve legacy keys; aliases do not create another dossier. Print reads only the recorded published snapshot and revision, never a working private draft.

For a mutation keep the returned commercial revision; native editor writes send x-b2b-proposition-revision as a positive integer and receive proposition_revision plus X-B2B-Proposition-Revision. Follow-up expected_version is a separate counter. Cart transfer Idempotency-Key is a separate16–128character key. Draft publication also checks native draft_version. These values cannot substitute for each other.

Publication returns the same proposal/Order binding; opening/staging/cancelling a pending native editor preserves the commercial revision; a direct write or confirmed edit creates a private revision. Pending/requested changes block acceptance and publication under the financial lease, including the authoritative confirmation wrapper before effects. A stale action must be refused without silently fetching and accepting a newer revision. An already confirmed identical retry returns the same native Order, while a competing financial operation is refused. This does not promise exactly-once external email/payment delivery. Use the engine's supported confirmation facade rather than native draft conversion or generic workflow execution.

## Complete synthetic read/refusal examples

Set BACKEND_URL, ADMIN_TOKEN, COMPANY_ID, PROPOSITION_ID, CUSTOMER_TOKEN, OTHER_CUSTOMER_TOKEN and PUBLISHABLE_KEY from an isolated application. ADMIN_TOKEN identifies a merchant User; OTHER_CUSTOMER_TOKEN belongs only to another Company. No values below are credentials.

```sh
curl --fail-with-body "$BACKEND_URL/admin/b2b/quote-requests?limit=20&offset=0&order=-created_at" \
 -H "Authorization: Bearer $ADMIN_TOKEN"
curl --fail-with-body "$BACKEND_URL/store/b2b/companies/$COMPANY_ID/quotes/$PROPOSITION_ID" \
 -H "Authorization: Bearer $CUSTOMER_TOKEN" -H "x-publishable-api-key: $PUBLISHABLE_KEY"
# Refused before exposing the Company's dossier.
curl -i "$BACKEND_URL/store/b2b/companies/$COMPANY_ID/quotes/$PROPOSITION_ID" \
 -H "Authorization: Bearer $OTHER_CUSTOMER_TOKEN" -H "x-publishable-api-key: $PUBLISHABLE_KEY"
```

Successful detail uses proposition plus the quote alias on quotes endpoints. The historical Medusa 2.23.0 campaign observed that Medusa normalized HTTP409 CONFLICT responses to `code:"invalid_state_error"` and a generic native message; business identifiers documented by the shared engine are internal diagnostics, not guaranteed HTTP JSON codes. Re-read the record/revision after a conflict. Other native error envelopes retain type/message and an optional code; legacy transition failures can be400 invalid_data rather than409. A denied cross-Company ID can be403 or404 according to the guard. Inspect absence of stock/payment/order mutations as well as HTTP status. These examples are a reproducible contract, not runtime evidence for a particular host.


## Retained RFQ cancellation and native payment display

Core 1.0.4 supplies POST `/admin/b2b/companies/:company_id/propositions/:proposition_id/cancel` and its Store counterpart, with `quotes/:quote_id/cancel` aliases. Body is `{revision,message?}` (optional trimmed message 1..4000). Only customer-origin requests in requested, draft, published or changes_requested can be cancelled, including expired ones. Admin requires native Order update rights; Store rechecks current active Buyer membership and visibility. Cancellation is terminal cancelled, closes follow-up, and retains the native draft, source Cart, snapshots and audit history. Replays return the first decision. Edit/publish/confirm are refused afterward. This is separate from rejection/withdrawal and native Order cancellation/refunds.

Opening/cancelling an unchanged published native Items editor preserves its status/revision/expiry/snapshot; while native pending/requested changes exist, acceptance is explicitly refused. A saved private revision still needs publication after a later Cancel. No Cancel action implicitly republishes it.

Confirmed means accepted/converted, not paid. The read-only `payment` projection is null before confirmation, otherwise `{order_id,status}` from native Medusa Order aggregation. Captured displays Paid; Authorized, partial capture/refunds and Unavailable stay distinct. Unknown/failed native reads give status:null. No payment/provider payload is copied into negotiation history/storage. The existing View order action opens the linked native Order.


## Existing customer RFQ refusal compatibility

On the existing Store `POST /store/b2b/companies/:company_id/quotes/:quote_id/reject` route, a customer-origin RFQ refusal now records terminal `cancelled`, just like explicit cancellation. The body remains `{revision,message?}`. It accepts requested, draft, published and changes_requested RFQs, including expiry; it keeps the source Cart, native draft, public snapshot and history. The history action is cancelled with internal reason customer_rejected, not a reopenable customer_rejected status. An authorized same-revision retry returns the first decision unchanged; current Company membership and visibility are rechecked before retry, so revoked Buyers cannot retrieve the result through this write.

This mapping is conditional on Store actor and customer origin. Store refusal of a merchant-origin Sales Proposal still records customer_rejected; Admin refusal still records merchant_rejected, preserving their existing revision/rejection rules. There is no Store propositions/:proposition_id/reject route in this edition: use the existing quotes route or the explicit cancel aliases. No new refusal alias is installed. Shared backend handlers apply the same conditional policy; they do not supply authorization to an untrusted caller.
