# Shared negotiation reference for Medusa 2.23.1

> Core 1.2.0 contract. Current qualification is pending its exact receipt. Passed counts and T2/T5/historical integration statements below refer to their earlier campaigns, not to this edition. Historical receipts/hashes must retain their original identities.

The backend is included in `@mantajs/core@1.1.0-alpha.3`. Install a business facade (`@mantajs/quotation@1.1.0-alpha.3` or `@mantajs/sales-proposals@1.1.0-alpha.3`) or register a custom backend capability; declare Core once and migrate its native modules. Company Payment Options and Bank Transfer are optional integrations. See [installation](installation.md) for exact peers and registration. The engine provides revisioned merchant proposals backed by native draft orders. Publishing does not convert the draft. Customer change requests preserve the published snapshot. Card confirmation authorizes before native conversion, with workflow compensation on conversion failure; deferred authorization permits an unpaid order. The same native draft ID becomes the confirmed order.

Admin APIs live under `/admin/b2b/companies/:company_id/propositions`; Store APIs use `/store/b2b/companies/:company_id/propositions`. Actions include publish, withdraw, reject, request-change, confirm, and customer-RFQ cancel. Every action verifies current revision; business access and company payment policy are checked at confirmation. Amounts, taxes, promotions and shipping are native Medusa calculations. Opening/staging/cancelling a pending native editor preserves the commercial revision. A direct commercial write or confirmed native edit invalidates publication into a private draft; a late failure may leave that private revision. Pending/requested native changes explicitly block publication and confirmation under the financial lease, including the authoritative confirmation wrapper before effects. Direct native draft writes/conversion and pre-confirmation payment operations are blocked for bound propositions.

The consuming app supplies native payment/tax/fulfillment providers; this package contains no live payment credentials or country tax assumptions. The reference demo uses explicitly simulated cards and bank transfer. No real card processing or tax-policy certification is implied.

## Shipping and company terms composition

The company payment plugin is optional. Without it, confirmation uses the native conversion path with no extended payment schedule. With it, the payment-policy and schedule contract below applies. The weight shipping provider is optional: any configured native shipping option can be used. For weight rate cards, this plugin pins a server-owned published version on publication and supplies it through native draft pricing hooks; unpublishing/editing clears that pin so the new revision uses the current rate. An explicitly negotiated shipping amount stays manual. No client shipping data can choose the pin.

Confirmation accepts `{revision,payment_code,payment_policy_version,payment_data?}`. Send the version returned by the current Store proposition. The server calculates a signed prepared schedule from the final native TTC, authorizes every amount due now, converts the draft once, persists the schedule, then records the final proposition state. Failed native conversion compensates initial authorizations or refunds native captured money. Commitment terms may create an unpaid order; future net terms need no fake initial payment session. A confirmed retry returns the same order/schedule. Future payments use the company payment plugin's scoped schedule APIs.

A confirmation requiring further PSP action leaves the proposal unconverted; a real provider's client/3DS flow remains application work. The reference UI only simulates approved/refused card authorization and pending bank transfer. Native bank receipts are merchant-attested received funds.

Historical 2.22.5 acceptance recorded 82 HTTP proposition responses and 178 schedule responses, plus desktop/mobile simulated-payment journeys. Those counts do not qualify this candidate. Use the current [compatibility matrix](compatibility.md) for its archive, HTTP and browser scenarios.

## Bilateral quotes and configuration

The package owner is now `@mantajs/core`; persistent module identity `b2b_proposition_management`, its tables and existing native draft IDs remain unchanged. Canonical routes are `/admin/b2b/companies/:company_id/quotes` and `/store/b2b/companies/:company_id/quotes`. Responses include `quote`/`quotes`, with legacy `proposition`/`propositions` aliases. Existing proposition routes run the same engine. The business plugins provide the **Sales proposals** and **Quote requests** Admin entries; Core retains **Carts** and **Draft orders**. Core adds no negotiation screen itself. See [API](api.md) for the current route contract; legacy backend aliases remain available.

Quotation and Sales Proposals registry declarations determine `{customer_initiated,merchant_initiated}` respectively. Historical database flags do not override them. Compatibility `GET /admin/b2b/quote-settings` and `GET /store/b2b/quote-settings` expose the effective origins. The former POST refuses mutation with HTTP 409 and `configuration_managed_in_code`. Change the plugin composition in code and restart/rebuild to change initiation. Removing an origin prevents new quotes; it does not hide or cancel existing quotes.

A customer initiates `POST /store/b2b/companies/:company_id/quotes {cart_id,message?}`. The cart must belong to that customer and company, remain uncompleted, and use company addresses. Requests supply no commercial prices. The server copies quantities/variants, company addresses, selected native shipping option and native promotion codes, then recalculates a new draft using native company prices and providers. The source cart remains independent, uncompleted and unmodified; this is a request snapshot rather than a cart checkout. Repeating the same active request returns that quote. A declined, withdrawn, cancelled or confirmed quote permits a fresh request from an otherwise eligible source cart.

Lifecycle: customer `requested` → merchant edits native draft (`draft`, revision incremented) → publishes (`published`) → customer requests changes (`changes_requested`) or records commercial acceptance (native Draft unchanged), then separately places the accepted offer (`confirmed`) or refuses through the legacy Store reject route (terminal `cancelled` for customer-origin RFQs). Merchant can reject a request (`merchant_rejected`), withdraw, or reopen an existing rejected revision; cancelled RFQs cannot be reopened. Store refusal of a merchant-origin proposal remains customer_rejected. Customer RFQs can also POST `.../cancel {revision,message?}` under Admin or Store propositions/quotes aliases from requested, draft, published or changes_requested, including expiry. This writes retained terminal cancelled, closes follow-up, and preserves the native draft, source Cart, snapshots and history. Replays keep the first decision. Edit/publish/confirm are refused afterward; confirmed requires native Order cancellation/refunds instead. Both origins use the same publish/accept/payment compensation engine. Draft creation happens at the start; conversion to a committed order happens at placement. The dedicated `/accept` action never converts or funds the Draft; see [commercial acceptance and placement](acceptance.en.md).

Publishing accepts `{revision,expires_at?}` with a future ISO timestamp. An expired quote remains visible with `expired:true`, but acceptance and change requests fail; the merchant can create and publish a fresh revision. Re-publication without expiry clears the old expiry. Confirmation rechecks expiry after payment authorization as well as before accepting. Confirmed retries retain their idempotent order response.

Both actors can `POST .../quotes/:quote_id/messages {revision,text}`. Discussion is durable and distinct from the commercial revision. Detail includes the latest 100 messages; `GET .../messages?offset=0&limit=50` pages the full discussion, with count. The customer can `POST .../quotes/:quote_id/reject {revision,message?}`: customer-origin RFQs record retained terminal cancelled, while merchant-origin proposals retain customer_rejected. No Store propositions/reject alias is installed. All reads/writes validate current company access, and Store never sees an unpublished merchant-only draft.

The current editor deliberately represents **one shipping profile per quote** and rejects mixed-profile products and a shipping option from another profile before publication. A native cart with multiple shipping methods must be split into separate quotes. Native calculated fees still refresh as quantity, physical products, selected country, promotion or shipping option changes. No arbitrary option is selected automatically.

### Upstream design reference

Reviewed `medusajs/b2b-starter` at commit `5f54549463777ae84560e794babb3d7c18b8e86b`, especially `apps/backend/src/workflows/quote/workflows/create-request-for-quote.ts` (MIT). Its useful pattern is RFQ → native draft → native order at acceptance. This implementation reuses our existing Medusa draft workflows rather than copying a second starter lifecycle; no upstream source was copied. It adds company-scoped ownership/current access, merchant initiation, explicit snapshots/revisions, payment conditions and compensation. The starter is reference material, not an installed dependency.

## Cart transfer

A transfer moves a Cart into a native draft and freezes the Cart through the Core purchase hold; it is not a copy. The initiator (customer or merchant user) is independent of the intent (`quote`, `assistance`, `prepared_order`, the last one merchant only). Merchant direct creation without a Cart is unchanged.

`GET .../carts/:cart_id/transfer-preview` (Store and Admin) returns `{cart_id,fingerprint,eligible,blockers,purchase_state}` without locking; Admin also gets `default_customer_id`, the Cart owner. `POST .../cart-transfers {cart_id,intent,expected_fingerprint,message?}` (Admin also requires `justification` and accepts `customer_id`) needs an `Idempotency-Key` header of 16–128 characters `[A-Za-z0-9_.:-]`. The key is scoped by Company + actor; reusing it for another body returns HTTP422 (type `duplicate_error`, code `invalid_request_error`) in Medusa2.23.1. The internal diagnostic is `idempotency_key_reused`. Responses: 201 committed, 200 replay, 202 + `Retry-After` while another worker drives it, 409 `cart_transfer_failed` (Cart left open) or `cart_transfer_needs_attention` (Cart stays reserved). `GET .../cart-transfers/:transfer_id` reads the status and resumes an interrupted transfer; a Buyer only sees their own transfers. Store responses use an explicit allowlist. Every response carries `cart_pointer {action,cart_id}`: on `compare_and_clear` the client clears its current Cart pointer only if it still equals `cart_id`.

Under the locks `b2b-checkout:{cart}` then `{cart}`, the server rechecks the Company, the active Buyer, Cart ownership, the fingerprint, an open purchase state, no order and no engaged payment session, then claims one row per Cart. The saga holds the Cart, creates the draft with an ID derived from the claim (`metadata.b2b_transfer_id` marks it), then commits the proposition and the hold. Prices are recalculated natively from the server snapshot. A refusal before the draft releases the hold. Once a draft may exist, the hold is never released: the transfer stops at `needs_recovery` or `conflict_detected` for a merchant. Publish and confirm refuse a transferred proposition until its hold is committed.

The fingerprint covers every business field the transfer copies or relies on: Cart, region, sales channel, currency, owner, contact email, lines (variant, quantity, unit price), shipping options and amounts, promotion codes, totals, and both addresses field by field with their phones. Timestamps, metadata, payment rows and row IDs are left out.

Addresses: both Cart addresses must reproduce a Company address of the same kind on every field (names, company, `address_1`, `address_2`, city, province, postal code, country; blanks and country case are normalised, the phone is not compared). Otherwise the preview is `eligible:false` with `cart_shipping_address_unrecognized` or `cart_billing_address_unrecognized`, and the POST is refused before any claim, hold or draft. Nothing falls back to Company defaults. The draft receives the Cart fields; each phone is the Cart phone, or the Company one when the Cart has none. The Company entries are checked again under the hold: an entry edited or removed since the claim fails the transfer and frees the Cart.

Addressee: a Buyer always addresses the draft to themself; the Store body is strict and has no `customer_id`. A merchant may name `customer_id`, an active Buyer of this Company with an existing native customer; the default is the Cart owner if still active. After the creator is revoked, a colleague can receive the draft; the creator is not reactivated and stays on record (`snapshot.cart_customer_id`, history `source_cart_customer_id`). The choice enters the request hash and the audit snapshot. The actor, the Cart creator, the contact email and the addressee stay distinct.

Legacy RFQ copies keep their route and behaviour. Existing customer RFQs are labelled `entry_mode: copy` and never transferred retroactively. A copy does not hold the Cart, and a held, transferred or claimed Cart refuses a new copy.

### Recovery worker and commercial outbox

The scheduled job `b2b-recover-cart-transfers` runs every minute. Each pass takes at most 25 unsettled transfers and skips rows touched in the last 30 s (`updated_at`), which are left to their in-flight request. The queue order is `recovery_queued_at`, else `updated_at`, oldest first. The selecting statement stamps `recovery_queued_at` on every row it takes, including rows whose lease turns out busy, and skips rows locked by a concurrent pass. A row that stays busy therefore moves behind the others and cannot starve them. The stamp changes neither version, state nor `updated_at`, and no lease is forced. Each row goes through the same drive as an HTTP request, with the same Cart locks, lease and fencing. The job resumes `started`, `holding`, `drafting`, `drafted` and `committed` without a final marker. On a `failed` row, it releases the hold only if the hold is still ours and uncommitted. A hold that is absent or owned by another holder is left untouched. In both cases, the row is marked `settled_at`. If our hold is already committed, the Cart is transferred: the row moves to `conflict_detected` (`failed_hold_committed`), nothing is released and the row is not settled. The job never selects `needs_recovery` or `conflict_detected`. It releases nothing, recreates nothing and creates no payment or order. Logs carry counts, transfer IDs and error codes only.

`GET /admin/b2b/companies/:company_id/cart-transfers?state=&limit=&offset=` lists unsettled transfers of that Company, oldest first, without snapshot, hashes, idempotency key, message or justification. It reads only and drives nothing.

When a transfer completes, the final marker and one `b2b_commercial_event` row named `b2b.cart.transferred` are written in the same transaction, after the Core hold commit. The unique `dedupe_key` (`b2b.cart.transferred:{transfer_id}`) keeps replays, concurrent drivers and worker passes at one row. A finalization replayed after settlement returns the first result unchanged: same `settled_at`, `hold_committed_at` and outbox row, whatever its date. The payload contains `transfer_id`, `company_id`, `proposition_id`, `source_cart_id`, `initiator {type,id}`, `intent` and `revision` (1). It contains no snapshot, address, price, message or payment data. The server chooses the event name from a closed list. No Store or Admin route writes events. Nothing reads, emits or sends them yet; the table has no delivery or email status.

Limits of this slice:

- The native points are tested in `tests/integration/cart-transfer.ts`: honouring of the draft ID, duplicate-ID refusal, copied addresses, lookup including soft-deleted rows, lease, claims and concurrency. They passed on a real PostgreSQL database for the T2 engine, together with its migration and ORM snapshot. Sections (g) to (j), including later-date finalization replay, strict worker error checks, settlement and SQL queue rotation with held leases, passed on PostgreSQL and Redis in the frozen T2 recovery candidate. A failed row with our committed hold is covered by a unit test only.
- The additive migrations `Migration20261116150000` (`settled_at`, `b2b_commercial_event`) and `Migration20261116170000` (`recovery_queued_at`) have their ORM snapshot generated by the runner and reconciled with the additive SQL. Already completed transfers are backfilled as settled and get no retroactive outbox row. Older `failed` rows are checked once by the worker.
- The outbox only records rows. No subscriber, event bus emit, notification or email exists. The generated module service methods can still write `CommercialEvent` rows inside the module without the name allowlist.
- A lease held indefinitely by a stuck connection keeps that row unfinished until the connection ends; the other rows still rotate past it.
- The queue order has no dedicated index; the partial pending index bounds the scan to unsettled resumable rows.
- The optional message is stored with the proposition at commit.
- Only Company address book entries can be transferred. A Cart with a free-form address must be corrected first.
- A worker that loses its lease is fenced on our rows, not on native writes already in flight.
- The lease is a PostgreSQL transaction-scoped advisory lock with no TTL. It holds a pool connection inside an open transaction for the whole drive and ends at commit, rollback or disconnect.
- The Cart locks wait up to 30 s and expire after 120 s.
- A PSP session is refused, not neutralised.
- Recovery is driven by a status read and by the scheduled worker. The first T2 slice had neither worker nor outbox; this note is kept for history.
- `needs_recovery` and `conflict_detected` are resolved manually; the worker only lists them through the Admin route.
- The marker lookup on `order.metadata` is not indexed.
- Customer transfers follow `customer_initiated`.
- API keys cannot create Admin transfers.
- The transfer itself sends no notification. An application can invoke its HTTP protocol from a storefront or merchant action; the operational pending-transfer list has no dedicated recovery UI. The Quotation and Sales Proposals facades supply the commercial follow-up screens.

## Commercial follow-up

Each proposition carries one follow-up:
- **Next action**, `follow_up_action`: `prepare_offer`, `review_request`, `review_customer_changes`, `review_customer_message`, `await_customer_response`, `follow_up_customer` or `await_payment`. The policy in `src/negotiation/lib/followup-policy.ts` derives the expected actor (merchant or customer) from it.
- **Assignee**: a native User.
- **Due date**: future-only.
- **Intent.**
- **`follow_up_state`**: `open` or `closed`.
- **`follow_up_version`**: independent of the commercial `revision`. `follow_up_revision` names the revision the action refers to.

A follow-up change or a note never changes status, revision, publication, price or Cart.

`src/negotiation/lib/followup.ts` turns a change or a fact into one plan: the column patch, journal rows (`b2b_proposition_followup_entry`) and outbox rows. Under the advisory lock `b2b-proposition-followup:{id}`, the service writes that plan in the same transaction as the commercial update and the message. A failure leaves none of them. Lock order is the API proposition lock, then the follow-up lock; a transfer finalization takes the transfer lock first.

Admin routes, under both `propositions/:proposition_id` and `quotes/:quote_id` of `/admin/b2b/companies/:company_id`:
- `GET .../follow-up` returns the follow-up, `expired`, `expired_recorded_at` and `allowed_actions`.
- `POST .../follow-up {expected_version, action?, assignee_user_id?, due_at?, intent?}` has a strict body:
  - a stale version is a 409 `follow_up_version_conflict`;
  - the assignee must resolve through `retrieveUser`;
  - `intent` cannot be reset to `null`.
- `GET .../follow-up/journal?offset=&limit=` returns the journal.
- `GET|POST .../notes`: internal notes are in their own table (`b2b_proposition_note`). The text is 1–4000 characters and the author is the session user, never the body. A note adds a journal row of kind `note` but does not change the follow-up version.

Every route checks the Company of the proposition. Pagination is `limit` 1–100 (default 50) and `offset` ≤ 100000. Writes require a merchant user session; an API key is refused.

Facts:
- **Creation**: direct merchant drafts and legacy copies start at version 1. A transferred proposition starts its follow-up only at transfer finalization, in the finalization transaction. Before that, facts write only the commercial update, and a manual change is a 409 `transfer_incomplete`.
- **Commercial changes**:
  - publication → `await_customer_response`;
  - change request → `review_customer_changes`;
  - new revision → `prepare_offer`, or keeps the review of customer changes.
- **Messages**:
  - a customer message → `review_customer_message`, which clears the due date;
  - a merchant message is journaled without moving the action;
  - a customer message after closure opens a review without reopening the offer.
- **End of the offer**:
  - refusal and withdrawal close the follow-up and never touch the Cart;
  - expiry is computed, never a status. The first write that observes it records `follow_up_expired_at` once, with a `system` journal row and an outbox row, and stops the action. A new publication clears the marker.
- **Confirmation**: closes the follow-up, unless the order payment schedule has an amount due now that no authorized request covers. In that case the action is `await_payment`.
- **Retag**: changes `intent` only and journals it. Existing rows keep `intent = null` until a retag.
- **Store**: the Store sees only `followup.expected_actor`.

Outbox: `b2b.proposition.followup_changed`, one row per follow-up version (`dedupe_key` `…:{proposition_id}:{version}`), and `b2b.proposition.note_added`. The note event's payload has no note text. Rows are recorded only; nothing is dispatched and no reminder is scheduled.

`Migration20261116190000` is additive:
- the follow-up columns on `b2b_proposition`;
- a deterministic backfill of the current action from the status, with no journal or outbox history;
- the journal and note tables.

### Commercial writes and confirmation commit

Fresh writes. `applyCommercialFact` re-checks every commercial write under the follow-up lock, on the row it just read (`src/negotiation/lib/commercial-write.ts`):
- The caller passes the revision it checked, and the status where it matters. A mismatch is a 409 `commercial_revision_conflict` and writes nothing: no row, no journal, no outbox.
- The written status must be a permitted transition from the current one; otherwise it is a 409 `commercial_transition_refused`. Nothing leaves `confirmed`, `withdrawn` or `cancelled`. Confirmation requires `published` at the checked revision, even after authorization and conversion.
- A new revision must be the current one plus one.
- A message is refused if the revision its author saw has changed, and it is stored with that revision.
- Notes, follow-up changes and the lazy expiry marker carry no commercial column and are not blocked.

Confirmation commit. `status=confirmed`, with its `order_id`, revision, buyer, payment code and first `confirmed_at`, is the durable commit. It is the last step of `b2b-confirm-proposition`. Its history entry records the attempt id and the payment sessions and requests that attempt engaged.
- **Replay.** A replay by the same attempt writes nothing. Any other confirmation of a confirmed row is a 409 `confirmation_conflict`, so the first `confirmed_at` stays.
- **Lost response.** If the route or the finish step fails after this attempt's commit, `recoverConfirmation` reads the commit and returns the confirmed proposition instead of an error.
- **Financial lease.** `confirmProposition` (`src/negotiation/workflows/confirm.ts`) is the only confirmation entry; the workflow itself is not exported. It takes the lease `b2b-proposition-financial:{id}` (`src/negotiation/lib/lease.ts`): `pg_try_advisory_xact_lock` in a dedicated PostgreSQL transaction, with no TTL, held until the façade returns, then released at commit or rollback.
  - A second holder fails at once with 409 `proposition_busy`. Inside the holder, the lease is reentrant through `AsyncLocalStorage`; a continuation detached after release sees no lease.
  - The workflow's first step, the finish step, `ifUncommitted` and `revertAttemptPayments` re-check the lease on its own connection before any read or effect: without it, `not_allowed` `proposition_lease_required`; if the check fails, 409 `proposition_lease_lost`. So the commit read and the compensations run under the same exclusion as the commit.
  - The Redis lock (`locked`, 90 s) is kept only as a queue in front of the lease. It no longer decides exclusion.
- **Compensations once committed.** Upstream compensations re-read the commit (`src/negotiation/lib/confirmation.ts`):
  - bank submission removal and payment schedule deletion abstain;
  - the step `b2b-convert-proposition-draft-order` runs the real `convertDraftOrderWorkflow` as a nested run and stores its transaction (`src/negotiation/lib/native-step.ts`). Its compensation calls the native `.cancel` of that run only when no commit exists; once committed it abstains, so the conversion is kept. There is no throwing barrier any more;
  - payments are reverted only when they belong to a failed concurrent attempt and the commit did not engage them; payments of the committing attempt are never touched;
  - an older commit without recorded sessions counts as engaging all of them.
- **Unreadable commit.** If the commit cannot be read, the compensation throws instead of guessing. No durable retry worker currently resumes that failure.
- **Before any commit.** A failure cancels the attempt's payments and initial requests, deletes the schedule, removes the bank submission and restores the draft through the native cancel. This passed in `tests/integration/commercial-confirm.ts` on PostgreSQL/Redis with a synthetic manual provider.
- **Lost PostgreSQL connection.** The lease ends with its connection, and no PSP is fenced by it: an authorization already sent is not stopped. The next lease check fails with `proposition_lease_lost`, and the compensations then throw instead of deciding. The safe state is therefore: proposition still `published`, while the order may stay converted, its payments authorized and its schedule written. This state needs manual review; no worker resumes it.
- **No commercial-fact compensation.** The journal and outbox are never deleted and the follow-up version is never rewound, so a newer follow-up change or note survives. An outbox hit on an existing `dedupe_key` is not reported as created by the call.

Creation. `createLinkedProposition` separates creation from projection. After a failed creation it looks the proposition up by `draft_order_id`:
- a linked proposition is kept and returned;
- the draft is deleted only if no proposition exists;
- if the lookup fails, nothing is deleted.

A `project()` or response error after the creation deletes nothing. `discardProposition` refuses (409 `proposition_not_discardable`) a proposition that someone worked on:
- confirmed or linked to an order;
- past its first revision or follow-up version;
- with a note or a follow-up change;
- with a message from anyone other than its creator.

Limits of this slice:

- The final commercial-write, lease, follow-up, creation and outbox tests passed (112 unit tests). PostgreSQL/Redis integration passed for transfer/recovery, a new independent Cart, stale revision refusals, atomic messages and outbox, protected creation, private notes and confirmation replay.
- `tests/integration/commercial-confirm.ts` passed through the façade and the real store `confirm` handler with native conversion and `pp_system_default` (synthetic manual provider). It verifies failure at the finish step after authorization/conversion, draft restoration, canceled/removed payments, no active schedule, SQL exclusion of concurrent façade/route calls, successful confirmation, stable first confirmation date, and preservation of later follow-up and notes. These handler tests do not exercise HTTP authentication middleware or a live PSP.
- A PostgreSQL connection killed during an actual PSP operation has not been reproduced. The lost-connection refusal is unit-tested with a controlled fake connection; it is not a universal fence of external effects.
- No worker resumes a deferred compensation.
- Custom backend callers must prepare payments inside `withPropositionLease`, as the API does; the confirmation façade cannot retroactively serialize payment preparation performed before it was called.
- The finish step's update of the order context (actor, addresses) is not compensated. It is rewritten by the next attempt.
- A message checks the revision only, not a status change at the same revision. The closed-quote check stays in the route.
- A crash of the process between the native draft and the proposition leaves an orphan draft. Its recovery is T6.
- The additive migration and native ORM snapshot have been generated and compared; fresh migration/replay and upgrade preservation passed.
- The internal follow-up and note services were exercised against PostgreSQL. The custom note listing is `listPropositionNotes`, because `listInternalNotes` is the generated method.
- Expiry is recorded lazily on writes. There is no scheduled job, and `GET` only computes `expired`.
- No reminder sender exists: `reminders_enabled` is fixed to `false`, so no reminder is ever scheduled. Changes still mark older reminders as cancelled.
- The transfer failure message is neutral. The `needs_attention` wording is unchanged.
- Follow-up is exposed through the Admin API; a dedicated CRM board is outside this backend slice. The existing reference Storefront quote button uses the transfer API, persists its idempotency key before POST, resumes after interruption, and detaches only the matching source Cart after a completed server response. A failure or pending operation keeps the pointer. Refresh also drops a pointer whose Cart is already transferred.

## Bank commitment and commercial acceptance

Quote confirmation consumes Company Payment Options bank settings. A required private proof must be uploaded before customer commitment. Commitment converts the native draft once; `bank_transfer_state.accepted` may remain false until merchant approval or full funds, while `payment_schedule.totals.paid` remains zero until actual receipt. The reference UI distinguishes pending commercial acceptance from received money, supports rejected-proof replacement, and the native fulfillment route enforces preparation policy. Quote collection bank metadata reads are batched per request.

The additive follow-up schema and its native ORM snapshot have been generated and compared. The fresh schema/replay and upgrade of the earlier synthetic transfer database passed on the first T5 version; model and migration bytes are unchanged by the later confirmation candidate. `tests/integration/commercial-new-cart.ts` passed through real Company handlers and native workflows: a distinct new Cart remains editable and the transferred source stays blocked and intact. The Storefront adapter has separate tests for pointer detachment and interrupted requests; the native handler proof does not cover HTTP authentication middleware.

Backend integrations should use `confirmProposition` from `@mantajs/core/negotiation`. The raw `b2b-confirm-proposition` workflow is internal and refuses execution without the financial lease. It is no longer exported as `confirmPropositionWorkflow`; custom callers using that old export must migrate to the façade. No Store or Admin route accepts caller-supplied payment objects or lease tokens.


## Native payment status display

Acceptance records confirmed and the native Order binding; it does not assert paid funds. Current projections expose payment:null before confirmation, otherwise only `{order_id,status}`. Medusa getOrderDetailWorkflow aggregates the linked native payment collections using currency precision. UI displays captured as Paid, authorization as Authorized, and keeps partial capture/refund states distinct. Failed/unrecognized native reads expose status:null, shown as Unavailable. This read changes no negotiation/payment state and exposes no provider payload. Payment Options schedules/bank proofs retain their own separate contracts above.
