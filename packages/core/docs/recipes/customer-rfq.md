# Customer RFQ: Cart transfer, negotiation, acceptance and replay

> Historical execution recipe: package versions, script and verification receipt below identify the original tested edition. They do not qualify `1.1.0-alpha.3`. For the current candidate, commercial acceptance creates no Order; placement remains a separate authorized operation. See the installed Core `docs/negotiation/acceptance.en.md` and `acceptance.fr.md`.

This recipe exercises the compatible combined `/confirm` action with a Company Admin. Core 1.2 additionally provides a separate `/accept` commercial agreement that creates no Order, stock reservation or payment. An Employee uses the separate acceptance and authorized placement journey; the optional Approvals plugin supplies monthly thresholds and decisions. See the installed Core `docs/negotiation/acceptance.en.md` and `acceptance.fr.md`.


The verification tool is maintained as TypeScript source (`negotiation.mts`). Building the package emits the `negotiation.mjs` executable used by the commands below; no example application or template is included.

This recipe uses `@mantajs/core@1.2.0` and `@mantajs/quotation@1.0.1` on Medusa 2.23.1 / Node 24. From the built package, copy `negotiation.mjs` beside this document (TypeScript source: [negotiation.mts](negotiation.mts)); it uses Node built-ins and requires no Manta source checkout.

Status: **candidate runtime API replay passed**. The [verification receipt](../recipe-verification.json) records 67 RFQ HTTP checks (115 across both recipes), the exact tested Core 1.2.0/facade 1.0.1 base archives and script bytes. Runtime bytes were compared with the disposable backend. This is not a registry, npm cold-install or browser qualification; documentation resealing requires a new distribution identity.

## Prepare the isolated consumer

Start with a working native Medusa application, the exact packages registered once and migrated as described in the installed Core `docs/negotiation/installation.md`. Install only Core and Quotation for this recipe; optional Company Payment Options, Bank Transfer and real PSP providers require their own payment recipe. Supply native local test providers. Acceptance here converts an Order and does not mean payment was captured.

Use a disposable Company with an active registered Customer/Buyer, Company billing and shipping addresses, a native merchant **User**, and a second Customer who belongs only to another Company. The same retained Buyer token will be tested after membership revocation. Select an available, single-shipping-profile variant, sufficient stock or a synthetic unmanaged variant, a region with the Company's currency, a sales channel and its publishable key, and a valid shipping option. Complete Company addresses and delivery phone before transfer. No payment session may already exist on the source Cart. Customer initiation must be enabled; an installed facade alone cannot override an explicit disabled setting.

Populate `rfq.config.json` with IDs read from this consumer's actual Company, Customer, native region/channel/catalog and Company address responses. The strings below are placeholders, not reusable records. `shipping_option_id` must be available to the Cart; inspect its shipping-options response before continuing if availability is uncertain.

```json
{
  "company_id": "FROM_COMPANY_RESPONSE",
  "customer_id": "FROM_CUSTOMER_RESPONSE",
  "region_id": "FROM_REGION_RESPONSE",
  "sales_channel_id": "FROM_CHANNEL_RESPONSE",
  "variant_id": "FROM_VARIANT_RESPONSE",
  "shipping_address_id": "FROM_COMPANY_SHIPPING_ADDRESS_RESPONSE",
  "shipping_option_id": "FROM_AVAILABLE_SHIPPING_OPTION_RESPONSE",
  "transaction_email": "rfq-recipient@example.test",
  "shipping_phone": "+33100000000",
  "quantity": 2,
  "negotiated_quantity": 3,
  "negotiated_unit_price": 25,
  "revised_quantity": 4,
  "revised_unit_price": 24
}
```

Set `BACKEND_URL`, `ADMIN_TOKEN`, `CUSTOMER_TOKEN`, `OTHER_CUSTOMER_TOKEN` and `PUBLISHABLE_KEY` through the local shell's secret/environment mechanism. Native email/password authentication endpoints are `POST /auth/user/emailpass` and `POST /auth/customer/emailpass`, with `{email,password}`; read `token` from each successful response. Do not put credentials in the config, state, URLs or evidence. `ADMIN_TOKEN` must identify a native User; a native secret API key is refused on this commercial chain. Use a unique state filename for this intent and preserve it privately.

## Run the complete journey

Run each command only after the previous one succeeds:

```sh
node negotiation.mjs rfq prepare rfq.config.json rfq.state.json
node negotiation.mjs rfq init rfq.config.json rfq.state.json
node negotiation.mjs rfq negotiate rfq.config.json rfq.state.json
node negotiation.mjs rfq confirm rfq.config.json rfq.state.json
node negotiation.mjs rfq revocation rfq.config.json rfq.state.json
```

`prepare` creates a real Company Cart with explicit contact, adds the variant and selects shipping. Core copies Company addresses; the request does not submit arbitrary client prices. The script immediately records the returned Cart ID.

`init` reads `GET /store/b2b/companies/:company_id/carts/:cart_id/transfer-preview`. It requires `eligible:true`, retains the returned fingerprint, and saves an allowed 16–128-character idempotency key and exact body **before** its first POST. It sends `intent:"quote"` to `.../cart-transfers`. A completed transfer returns 201, an identical replay 200; both must identify the same transfer and negotiation. Changed body with the same key must return 422 (`type:"duplicate_error", code:"invalid_request_error"`) on Medusa 2.23.1. The published handler throws DUPLICATE_ERROR; it is distinct from a native conflict. The script checks the source Cart is transferred and further Cart mutation returns 409. This is a hold/transfer, unlike legacy `POST .../quotes {cart_id,message?}`, which copies and leaves its source independent.

Store may receive `proposition:null` before publication. Read `transfer.proposition_id` on completed transfer, then obtain the merchant detail using that ID. Do not assume a Store transfer response contains the private draft. The script follows that exact envelope.

The merchant opens the bound native draft, edits the returned item ID, requests and confirms the native edit, then publishes using the returned commercial revision. Every native write sends `x-b2b-proposition-revision` and reads `proposition_revision` plus `X-B2B-Proposition-Revision`. An open native edit must block Buyer confirmation. An old commercial revision must fail company-scoped publication/acceptance with 400 `invalid_data`; a stale native editor header returns 409. Neither action silently fetches a newer revision and accepts it.

`negotiate` first opens an unchanged native editor on a published offer, checks Buyer confirm is blocked with 409 and checks publication through the observed draft `/proposal` facade is blocked with 409. It cancels the editor and compares the actual public Store draft snapshot, revision and expiry. It then posts a public message and change request with the observed revision. The merchant saves revised quantity/price through the same native draft and republishes. Follow-up version, native draft version, commercial revision and Cart fingerprint are distinct values; none substitutes for another.

`confirm` first checks another Company's Customer cannot read or confirm this dossier and that status/revision/Order binding remain unchanged. It then sends `{revision}` to the supported Store confirm action, repeats the identical body, and requires both `order.id` values to equal the **original draft ID**. Merchant detail must persist that same `order_id`, native detail must report `is_draft_order:false`, and the B2B Order count must not change during replay. Run without other writers to make the count assertion meaningful.

`revocation` removes this dedicated fixture's Buyer membership using `DELETE /admin/b2b/companies/:company_id/buyers/:customer_id`, retains the existing Customer token, and checks dossier read and identical confirmation replay are refused. It compares persisted commercial state and Order binding, then restores membership in `finally` with `POST .../buyers {customer_id}`. If the process is killed, follow the restoration procedure below.

## Inspect the actual HTTP calls with curl

The Node script owns response parsing, state and assertions. These equivalent reads help inspect the real response envelope; IDs are extracted from its captured responses:

```sh
COMPANY_ID=$(node -p 'JSON.parse(require("fs").readFileSync("rfq.state.json")).company_id')
CART_ID=$(node -p 'JSON.parse(require("fs").readFileSync("rfq.state.json")).cart_id')
PROPOSITION_ID=$(node -p 'JSON.parse(require("fs").readFileSync("rfq.state.json")).proposition_id')
curl --fail-with-body "$BACKEND_URL/store/b2b/companies/$COMPANY_ID/carts/$CART_ID/transfer-preview" \
  -H "Authorization: Bearer $CUSTOMER_TOKEN" -H "x-publishable-api-key: $PUBLISHABLE_KEY"
curl --fail-with-body "$BACKEND_URL/admin/b2b/companies/$COMPANY_ID/quotes/$PROPOSITION_ID" \
  -H "Authorization: Bearer $ADMIN_TOKEN"
```

To inspect an uncertain transfer, keep the same state and request its actual ID:

```sh
TRANSFER_ID=$(node -p 'JSON.parse(require("fs").readFileSync("rfq.state.json")).transfer_id')
curl -i "$BACKEND_URL/store/b2b/companies/$COMPANY_ID/cart-transfers/$TRANSFER_ID" \
  -H "Authorization: Bearer $CUSTOMER_TOKEN" -H "x-publishable-api-key: $PUBLISHABLE_KEY"
```

A status read can resume transfer work. On 202 observe `Retry-After`, keep the Cart pointer and rerun `init` with the same file/key/body after that delay. Do not proceed to `negotiate` until state has `initialized:true`. On a completed response apply `cart_pointer.action:"compare_and_clear"` only if the storefront's current Cart ID still equals its `cart_id`; never clear a newer Cart. The script stores this instruction but has no storefront state to mutate.

## Refusals and interruption recovery

Expected errors are 403/404 for another Company's or revoked Buyer's access. Stale company-scoped publish/confirm revisions return 400 `invalid_data` through the historical policy validator; stale native-editor revision headers and observed native draft versions return 409. In this recipe, acceptance from requested/changes_requested also returns 400, while a published offer with pending native edits returns 409. These distinct guards must not be conflated. Medusa 2.23.1 can normalize conflicts to `type:"conflict", code:"invalid_state_error"` with a generic message. Internal names such as `commercial_revision_conflict` are not stable HTTP JSON codes.

A transfer failure before draft creation may return the Cart to open. `needs_attention`, `needs_recovery` or `conflict_detected` requires authorized merchant investigation. Never release a hold, generate a fresh key, recreate a draft, or reopen a transferred Cart to force progress. A new customer purchase uses a distinct new Cart. The scheduled recovery worker and supported status read own supported replay; uncertainty is not success.

Creation of the original Cart is not an idempotent transfer call. If `prepare` fails or its response is lost, inspect the state and actual Company Carts before any retry. `creation_inflight:true` deliberately blocks blind reruns; reconcile the created Cart, its lines and shipping, then set the captured `cart_id`, `prepared:true` and `creation_inflight:false` only after inspection. Do not invent a missing ID.

After interruption in a native edit, read merchant negotiation detail and the bound native `/orders/:id/changes` through `/admin/b2b/negotiations/:negotiation_id/native`. Save or cancel the actual pending edit using the observed revision. A late save failure can leave a private commercial revision. Do not automatically replay the entire `negotiate` command, which would add another message/change request. Reconcile first. If confirmation's response was lost, `confirm` can replay its saved `confirm_body`; it never substitutes a freshly observed revision for that body.

If `membership_restore_required:true`, re-add only the dedicated fixture Customer with the documented Admin buyers route, then verify membership. Keep the synthetic state/evidence privately; it contains commercial responses, but no tokens. Retain the receipt before cleaning up only recipe-owned resources.

## Verification scope

The [verification receipt](../recipe-verification.json) identifies the tested Core 1.2.0 and facade 1.0.1 base archives, the executed script, 115 HTTP checks across both recipes, and before/after backend artifact identity. All five commands passed for each recipe; the dedicated fixture memberships and quotation settings were restored. The compared compiled backend contained 460 Core files and 5 files per facade. Historical Core 1.0.5/facade 1.0.0 receipts do not qualify these versions.

This was an isolated synthetic backend with local PostgreSQL/Redis, native local test providers and notification capture. No real PSP, SMTP or funds were used. Same-key/same-body transfer replay and identical confirmation replay were executed; no SIGKILL or interrupted-transfer recovery was executed by this recipe. Browser UI, enterprise roles, load/SLA and general production readiness are outside this receipt. The recipe ran against an existing disposable backend with compared runtime bytes; this is not an independent cold npm consumer or a new registry-resolution qualification.
