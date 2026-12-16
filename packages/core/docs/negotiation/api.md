# HTTP API

Core 1.1.0-alpha.3 supplies the shared routes; facades supply their business collections. `company_id` is an actual Company ID; `quote_id` and `proposition_id` identify the same negotiation. See [security](security.md), [detailed transfer/confirmation contracts](reference.md) and the [complete source route inventory](api-route-inventory.md). A listed route is not runtime qualification.

Admin Company collections return up to 100 records in descending creation order. Store Company collections in the unreleased Core 1.2.0 candidate accept `offset=0..100000` and `limit=1..100` (defaults 0 and 50); numeric query strings are accepted and other query fields are refused. They return `{propositions,count,offset,limit}`, ordered by descending creation time and then descending ID. `count` covers all visible records for the authorized Company and installed origins, before pagination. Unshared merchant preparations are excluded; shared offers remain visible while a private revision is prepared. An offset past the last record returns an empty collection with the same count. Clients can request successive pages until `offset + propositions.length >= count`. Global collections filter/count before pagination; messages have separate pagination. Quotes aliases add `quote`/`quotes` to historical `proposition`/`propositions` response keys and preserve pagination metadata. Business validation may use INVALID_DATA/400; do not assume every conflict returns 409.

On Medusa 2.23.1, the native HTTP handler normalizes CONFLICT to 409, `type:"conflict"`, `code:"invalid_state_error"` and its generic message. Names such as `commercial_revision_conflict`, `draft_edit_pending` and `proposition_busy` are internal diagnostics, not guaranteed HTTP JSON codes. Reload the record/revision/native state after a conflict. Other errors retain their own native envelope, e.g. NOT_ALLOWED/400 for `purchase_minimum_not_met`.

<a id="transfert-recommandé-pour-le-parcours-panier"></a>
## Recommended Cart transfer

Set BASE_URL, COMPANY_ID, CART_ID, CUSTOMER_TOKEN and PUBLISHABLE_KEY from an isolated application. Never put tokens in URLs. First read preview:

```sh
curl "$BASE_URL/store/b2b/companies/$COMPANY_ID/carts/$CART_ID/transfer-preview" \
  -H "Authorization: Bearer $CUSTOMER_TOKEN" \
  -H "x-publishable-api-key: $PUBLISHABLE_KEY"
```

Substitute actual returned IDs/fingerprint in transfer.json:

```json
{"cart_id":"cart_example","intent":"quote","expected_fingerprint":"fingerprint_from_preview","message":"Can you quote this quantity?"}
```

```sh
curl -X POST "$BASE_URL/store/b2b/companies/$COMPANY_ID/cart-transfers" \
  -H "Authorization: Bearer $CUSTOMER_TOKEN" \
  -H "x-publishable-api-key: $PUBLISHABLE_KEY" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: quote-request-example-0001" \
  --data-binary @transfer.json
```

Persist one 16–128-character key per intent; retry exactly the same key/body after interruption. Another body with that key is refused (`idempotency_key_reused`). First success is 201, replay 200, recovery in progress 202 with Retry-After. A third party gets no public record. The legacy `POST .../quotes {cart_id,message?}` is an independent copy, not this hold/transfer protocol.

<a id="inventaire-des-méthodes-et-chemins"></a>
## Methods and route families

The [source inventory](api-route-inventory.md) enumerates every export/alias. Bodies below and [reference](reference.md), [Documents](documents.md), [delivery](delivery.md) define validations. Paths here use `propositions/:proposition_id`; `quotes/:quote_id` aliases are listed in the inventory.

| Method | Path or action |
| --- | --- |
| GET/POST Admin | `/admin/b2b/companies/:company_id/propositions` and its quotes alias |
| GET Store | `/store/b2b/companies/:company_id/propositions` |
| GET/POST Store | `/store/b2b/companies/:company_id/quotes`; POST creates a legacy RFQ copy |
| GET/POST Admin, GET Store | `.../propositions/:proposition_id` (Store has no detail POST) |
| POST Admin | `.../publish`, `.../withdraw`, `.../reject` |
| POST Store | `.../request-change`, `.../accept`, `.../confirm`; rejection is under `quotes/:quote_id/reject` |
| POST Admin/Store | `.../cancel` for customer-origin RFQs, under both propositions and quotes aliases |
| GET/POST Admin | `.../propositions/:proposition_id/messages` and quotes alias |
| GET/POST Store | `.../quotes/:quote_id/messages` |
| GET/POST Admin | `.../notes`, `.../follow-up`; GET `.../follow-up/journal` |
| GET/POST Admin, GET Store | `.../cart-transfers`; POST Store also starts its transfer |
| GET Admin/Store | `.../cart-transfers/:transfer_id`, `.../carts/:cart_id/transfer-preview` |
| GET/POST Admin, GET Store | `/admin/b2b/quote-settings`, `/store/b2b/quote-settings` (Store GET only) |

<a id="tables-commerciales-et-drafts-natifs"></a>
## Business collections and native drafts

| Method and path | Contract |
| --- | --- |
| GET `/admin/b2b/sales-proposals` | Merchant origin, stage != preparation; `{propositions,sales_proposals,count,offset,limit}` |
| GET `/admin/b2b/quote-requests` | Customer origin; `{propositions,quote_requests,count,offset,limit}` |
| GET either collection `/:id` | `{proposition}` with Company, stage, engaged_at, revision_in_progress, contact, delivery.email_enabled and separate payment projection |
| GET either collection `/:id/print` | Public snapshot and actual publication provenance/revision; initial RFQ prints as an initial request rather than an invented publication |
| GET `/admin/b2b/carts` | Core `{carts,count,offset,limit}`, server-derived Company/purchase_state |
| GET `/admin/b2b/carts/:id` | Core `{cart}` and transfer state |
| GET `/admin/b2b/draft-orders/:id/proposal` | `{proposition:null or {id,revision,status},draft_version}` observed for sharing |
| POST that same path | `{draft_version?,revision?,expires_at?}`, adopts/publishes the same Company draft, never creates a replacement Order |

Global collection query: `offset>=0`, `limit=1..100` (default 20), `q` up to 200 characters, `company_id`, `status` including cancelled, `stage=negotiation|ordered|closed`, `order=created_at|-created_at`, `expected_actor=merchant|customer`. Filter/count precede pagination. Search covers Company/native ID/contact without an arbitrary 1000-Company cap. Carts supports offset/limit/q/company_id. Preparations stay in Draft orders; engaged records are excluded before its count, including private revisions.

`draft_version` is optional in the compatibility schema. Supplied UI/observed-publication integrations send the GET value; a mismatch refuses sharing. Omitting it supplies no observed-native-version protection. Existing unpublished records require revision to publish again. First adoption may omit revision. Replaying a published share returns it without changing expiry; changing expiry requires a revision. Pending/requested native changes block publication; save or cancel them first.

<a id="façade-des-éditeurs-medusa"></a>
### Native editor facade

Prefix `/admin/b2b/negotiations/:negotiation_id/native`. Native Medusa 2.23.1 schemas/handlers apply; every call crosschecks negotiation, native Order and Company. Assets' historical provenance does not change host API version.

- GET `/orders/:id`, `/orders/:id/preview`, `/orders/:id/changes`, `/orders/:id/shipping-options`.
- GET/POST `/draft-orders/:id`, using Company addresses, permitted contact and metadata.
- POST/DELETE `/draft-orders/:id/edit`; POST `/edit/request`, `/edit/confirm`.
- POST `/edit/items`, `/edit/items/item/:item_id`; POST/DELETE `/edit/items/:action_id`.
- POST/DELETE `/edit/promotions`; POST `/edit/shipping-methods`; POST/DELETE `/edit/shipping-methods/method/:method_id` and `/edit/shipping-methods/:action_id` (under that draft path).

Every write requires positive-integer `x-b2b-proposition-revision`; response includes `proposition_revision` and `X-B2B-Proposition-Revision`. Preserve the observed revision; never silently refresh and retry a stale commercial action. Opening, staging, requesting or cancelling a native session preserves commercial status/revision/history. A direct draft write or `/edit/confirm` invalidates publication into a private draft revision. A late commit/write failure may leave that private revision; inspect/save before republishing.

Acceptance and publication explicitly refuse any native pending/requested OrderChange under the financial lease. The authoritative `confirmProposition` wrapper checks pending state before sales/payment effects as well. Cancel of an unchanged published editor restores acceptability once native changes are cancelled; it never republishes a previously saved private revision. Concurrent financial operations are refused.

There is no root Order deletion/conversion in this facade. Confirmation alone converts the bound draft. Native Core provenance protection applies. Public messages/private notes retain distinct routes and permissions.

<a id="corps-des-actions-historiques-de-négociation"></a>
## Action bodies

IDs are 1–120 characters; revision is an integer >=1. Action objects are strict except explicitly documented historical GET queries. Never supply stage, engaged_at, author_id or a computed Company in request bodies.

| Action | Body and restrictions |
| --- | --- |
| Admin legacy create | region_id, sales_channel_id, customer_id, items required. At most 200 strict `{variant_id,quantity,unit_price?}`; quantity 1..100000 integer, finite unit_price >=0. Optional valid email, shipping_phone 1..100, shipping_address_id, billing_address_id, promo_codes (max 50 strings 1..100), nullable shipping_option_id, finite custom_shipping_amount >=0. Creates a private native draft first; prefer the Core wizard for new journeys. |
| Admin legacy edit | Same optional commercial fields except customer_id; revision required. Invalidates publication before native mutation. Legacy variant/shipping-profile restrictions remain; use native editor facade for current journeys. |
| Admin publish | `{revision,expires_at?}`; future ISO datetime or null |
| Admin withdraw | `{revision}` |
| Admin/Store cancel | `{revision,message?}`; trimmed optional message 1..4000, customer-origin RFQs only; R/D/P/C allowed even expired; cancelled replay returns first record unchanged, confirmed refused |
| Store request-change | `{revision,message}`; trimmed message 1..4000 |
| Reject | `{revision,message?}`; trimmed optional message 1..4000. Store customer-origin RFQ maps to terminal cancellation, including prepared/expired RFQs. Store merchant-origin and Admin keep requested/published/changes_requested, non-expired rejection rules |
| POST messages | `{revision,text}`, trimmed 1..4000; session author; closed cancelled records refuse new public messages |
| Admin notes | `{text}` trimmed 1..4000; native User author, never Store-visible |
| Admin follow-up | `{expected_version,action?,assignee_user_id?,due_at?,intent?}`; version >=1, User ID or null, future ISO date with offset or null; intent/action validated against state |
| Store accept | `{revision}`; immutable commercial agreement only, returns `{proposition,acceptance,order:null,placement}` with the actual `draft_order` reference. Quotes use the equivalent accept alias. See [acceptance and placement](acceptance.en.md). |
| Store confirm | `{revision,payment_code?,payment_policy_version?,payment_data?}`; code 1..100, policy version >=0, provider object. Use projected terms if Payment Options exists; otherwise send revision alone, no fabricated session/schedule |
| Admin quote settings | `{merchant_initiated:boolean,customer_initiated:boolean}`, both required; `{quote_settings}` response |

Messages GET accepts offset>=0/limit1..100 (default50), returns `{messages,count,offset,limit}`. Notes/journal use offset0..100000/limit1..100 (default50), return notes/entries plus count/offset/limit. Actions return `{proposition}`, quotes aliases also `{quote}`. Store requires Customer session and the host's publishable key where configured; no URL tokens.

Cancellation retains Company, draft, source Cart, snapshots and history, closes follow-up, and cannot edit/publish/confirm afterward. It is not physical deletion or native Order cancellation. Buyer cancellation revalidates current Company membership and visibility. Refusal/withdrawal keep their existing separate contracts.

### Native payment display

For confirmed records, `payment` is `{order_id,status}` derived by native `getOrderDetailWorkflow` from the linked Order; before confirmation it is null. Native states include not_paid, awaiting, authorized, partially_authorized, captured, partially_captured, refunded, partially_refunded, canceled and requires_action. UI maps captured to Paid and preserves authorization/partial/refund distinctions. A failed/unrecognized read gives null status, displayed Unavailable. No provider data/collection payload or payment state is persisted in the negotiation. Acceptance alone never means paid.

| HTTP | Meaning and client response |
| --- | --- |
| 400 | Invalid body/header or inherited INVALID_DATA/NOT_ALLOWED business validation; do not assume success because no 409 occurred |
| 401 | Missing authentication |
| 403 | Forbidden permission/Company access/provenance; some guards conceal inaccessible IDs as 404 |
| 404 | Missing/inaccessible record, Company or draft; unavailable origin |
| 409 | Stale revision/native version, pending native edit, incomplete transfer or busy financial operation; re-read state, native error envelope applies |

A lost response after compatible confirmation can replay the same revision/actor and return the same Order. Transfer and email have independent idempotency keys; no exactly-once external delivery is promised.

## Business facades and route ownership

Facades/custom capabilities enable origins in one engine. Settings cannot enable an absent capability. Removing a facade never rewrites origins/statuses. Company-scoped compatibility collections can include both enabled origins; dedicated global facade collections filter one origin, including mixed-case HTTP paths. Generic Core cart preparation (`POST /admin/b2b/carts/:id/draft`) creates no negotiation; commercial transfer has its separate durable protocol.

Native Order read is required for Admin reads, update for mutations, and create additionally for compatibility creation/transfers. Quote settings use Store read/update. These add to Company/source guards and actual host RBAC; authentication alone is insufficient.

## Generated offer documents

See [Documents](documents.md) for immutable publication projection, authorized generation/download, workflows and application-owned templates. See [transactional delivery](delivery.md) for native Notification and shared-brand English/French templates.

<a id="identité-marchande-dans-la-chaîne-complète"></a>
## Merchant identity throughout the chain

Commercial Admin routes require a native User session/bearer and applicable policies. An authentication middleware mentioning api-key does not override Core's User-only authorization. Commercial Documents facades share this chain; standalone Documents and Purchase Rules have their own explicit Basic native-key adaptation. Global Core helpers require unscoped RBAC; User.metadata grants no delegated Company merchant access.


## Existing customer RFQ refusal compatibility

On the existing Store `POST /store/b2b/companies/:company_id/quotes/:quote_id/reject` route, a customer-origin RFQ refusal now records terminal `cancelled`, just like explicit cancellation. The body remains `{revision,message?}`. It accepts requested, draft, published and changes_requested RFQs, including expiry; it keeps the source Cart, native draft, public snapshot and history. The history action is cancelled with internal reason customer_rejected, not a reopenable customer_rejected status. An authorized same-revision retry returns the first decision unchanged; current Company membership and visibility are rechecked before retry, so revoked Buyers cannot retrieve the result through this write.

This mapping is conditional on Store actor and customer origin. Store refusal of a merchant-origin Sales Proposal still records customer_rejected; Admin refusal still records merchant_rejected, preserving their existing revision/rejection rules. There is no Store propositions/:proposition_id/reject route in this edition: use the existing quotes route or the explicit cancel aliases. No new refusal alias is installed. Shared backend handlers apply the same conditional policy; they do not supply authorization to an untrusted caller.
