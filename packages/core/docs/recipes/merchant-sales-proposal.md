# Merchant Sales Proposal: publish the same native draft and accept it once

> Historical execution recipe: package versions, script and verification receipt below identify the original tested edition. They do not qualify `1.1.0-alpha.3`. For the current candidate, commercial acceptance creates no Order; placement remains a separate authorized operation. See the installed Core `docs/negotiation/acceptance.en.md` and `acceptance.fr.md`.

This recipe exercises the compatible combined `/confirm` action with a Company Admin. Core 1.2 additionally provides a separate `/accept` commercial agreement that creates no Order, stock reservation or payment. An Employee uses the separate acceptance and authorized placement journey; the optional Approvals plugin supplies monthly thresholds and decisions. See the installed Core `docs/negotiation/acceptance.en.md` and `acceptance.fr.md`.


The verification tool is maintained as TypeScript source (`negotiation.mts`). Building the package emits the `negotiation.mjs` executable used by the commands below; no example application or template is included.

This recipe uses `@mantajs/core@1.2.0` and `@mantajs/sales-proposals@1.0.1` on Medusa 2.23.1 / Node 24. From the built package, copy `negotiation.mjs` beside this document (TypeScript source: [negotiation.mts](negotiation.mts)). It uses only Node built-ins and mounted HTTP routes; the consumer needs no private repository.

Status: **candidate runtime API replay passed**. The [verification receipt](../recipe-verification.json) records 48 Sales Proposal HTTP checks (115 across both recipes), the exact tested Core 1.2.0/facade 1.0.1 base archives and script bytes. Runtime bytes were compared with the disposable backend. This is not a registry, npm cold-install or browser qualification; documentation resealing requires a new distribution identity.

## Prepare a fresh consumer

Use a configured, migrated, isolated native Medusa application with the exact Core and Sales Proposals packages registered once. Follow the installed Core `docs/negotiation/installation.md` for peers and configuration. This recipe assumes no Company Payment Options or Bank Transfer plugin; it uses the standard supported confirmation path with `{revision}`. Native local test providers are sufficient. Real PSP authorization/3DS and delivery are separate application integrations; acceptance does not mean Paid.

Prepare one active Company with billing/shipping addresses, a registered native Customer associated as an active Buyer, a merchant native **User**, and a second Customer who belongs only to another Company. Select a region in the Company's currency, a sales channel/publishable key, one available product variant with sufficient synthetic stock, and an available shipping option of the same shipping profile. Enable merchant initiation; explicit false settings are respected even with the facade installed.

Read IDs from this actual consumer's native/Company responses and write `sales.config.json`. Placeholders below must be replaced; historical receipt IDs are not fixtures for a new application. The email and phone are transaction contact details and do not grant Company membership.

```json
{
  "company_id": "FROM_COMPANY_RESPONSE",
  "customer_id": "FROM_CUSTOMER_RESPONSE",
  "region_id": "FROM_REGION_RESPONSE",
  "sales_channel_id": "FROM_CHANNEL_RESPONSE",
  "variant_id": "FROM_VARIANT_RESPONSE",
  "shipping_address_id": "FROM_COMPANY_SHIPPING_ADDRESS_RESPONSE",
  "shipping_option_id": "FROM_AVAILABLE_SHIPPING_OPTION_RESPONSE",
  "transaction_email": "sales-recipient@example.test",
  "shipping_phone": "+33100000000",
  "quantity": 2,
  "initial_unit_price": 30,
  "shipping_name": "Synthetic delivery",
  "shipping_amount": 0,
  "negotiated_quantity": 3,
  "negotiated_unit_price": 25,
  "revised_quantity": 4,
  "revised_unit_price": 24
}
```

Set `BACKEND_URL`, `ADMIN_TOKEN`, `CUSTOMER_TOKEN`, `OTHER_CUSTOMER_TOKEN` and `PUBLISHABLE_KEY` through the local shell's secret/environment mechanism. Use `POST /auth/user/emailpass {email,password}` for the merchant User and `POST /auth/customer/emailpass {email,password}` for each Customer; retain each real returned `token` without writing it into evidence, config or URLs. A native secret Admin API key cannot substitute for a User in the complete commercial chain. Use a unique private state filename for this intent.

## Execute the complete commercial cycle

```sh
node negotiation.mjs sales prepare sales.config.json sales.state.json
node negotiation.mjs sales init sales.config.json sales.state.json
node negotiation.mjs sales negotiate sales.config.json sales.state.json
node negotiation.mjs sales confirm sales.config.json sales.state.json
node negotiation.mjs sales revocation sales.config.json sales.state.json
```

`prepare` calls `POST /admin/b2b/draft-orders` with Company, native region/channel, active Buyer addressee, explicit email/phone, Company shipping address, variant/quantity/negotiated unit price and a native shipping method. It saves the actual returned `draft_order.id`. This is a private native preparation. It creates no customer-visible Sales Proposal until publication.

`init` reads `GET /admin/b2b/draft-orders/:id/proposal` and saves the observed `draft_version` and existing `proposition.revision`, if any. It deliberately tests a different version and requires 409, then sends the **observed** values to `POST` of the same path. A first adoption can omit revision when the GET returns `proposition:null`; an existing unpublished record requires its observed revision. The response must have merchant origin and published status and remain bound to the exact original native draft ID. No second Order is created by sharing.

`draft_version` checks the native Order observed for publication. It is not the commercial `revision`, follow-up `expected_version`, or a Cart fingerprint. Although compatibility schema permits omission, this recipe sends it to refuse an unobserved native version. Replaying a published share does not change expiry; a new expiry requires a private revision and publication.

`negotiate` first opens a native edit on the published offer. While pending, Store confirmation and publication through `POST /admin/b2b/draft-orders/:id/proposal` with its observed draft version/revision must return 409. Direct company-scoped `/publish` is not used for this pending guard: an already published record is not a valid publish transition. It cancels that unchanged editor and checks commercial status, revision and published snapshot are unchanged. The Buyer then posts a public message and change request using the observed revision.

The merchant retrieves the bound native Order's actual item ID, opens `/admin/b2b/negotiations/:negotiation_id/native/draft-orders/:draft_id/edit`, stages the item edit, requests and confirms the native edit, and publishes the resulting private commercial revision. Every native write sends positive-integer `x-b2b-proposition-revision` and reads the returned `proposition_revision` plus response header `X-B2B-Proposition-Revision`. A stale company-scoped merchant publication and stale Buyer acceptance must each return 400 `invalid_data`; the historical shared policy validator uses INVALID_DATA. A stale native-editor revision header must separately return 409. The script never silently replaces a stale action with a newer revision.

`confirm` requires the Buyer-visible offer to be published, tries third-party read/accept with the other Company's Customer and compares persisted state/Order binding, then saves `{revision}` before accepting. First acceptance and its identical retry must both return `order.id` equal to the original draft ID. The persisted negotiation must be confirmed with that `order_id`, native detail must report `is_draft_order:false`, and the B2B Order count must not change during the identical confirmation replay. Isolate other writers while checking this count.

`revocation` removes only this dedicated fixture's Company membership, retains the existing Customer token and attempts both dossier read and identical confirmation replay. Both must be refused without commercial/Order binding changes. The script restores membership in `finally`. It does not erase the native Customer or audit provenance. Confirmed is separate from native payment status; no real collection, capture or settlement is asserted.

## Equivalent curl inspection

These calls use IDs and body values parsed from actual captured responses; they require no private imports:

```sh
DRAFT_ID=$(node -p 'JSON.parse(require("fs").readFileSync("sales.state.json")).draft_order_id')
COMPANY_ID=$(node -p 'JSON.parse(require("fs").readFileSync("sales.state.json")).company_id')
PROPOSITION_ID=$(node -p 'JSON.parse(require("fs").readFileSync("sales.state.json")).proposition_id')
curl --fail-with-body "$BACKEND_URL/admin/b2b/draft-orders/$DRAFT_ID/proposal" \
  -H "Authorization: Bearer $ADMIN_TOKEN"
curl --fail-with-body "$BACKEND_URL/store/b2b/companies/$COMPANY_ID/quotes/$PROPOSITION_ID" \
  -H "Authorization: Bearer $CUSTOMER_TOKEN" -H "x-publishable-api-key: $PUBLISHABLE_KEY"
curl --fail-with-body "$BACKEND_URL/admin/b2b/orders/$DRAFT_ID?fields=id,is_draft_order" \
  -H "Authorization: Bearer $ADMIN_TOKEN"
```

After `init`, its observed share body can be inspected without fabricating a version:

```sh
node -e 'const s=JSON.parse(require("fs").readFileSync("sales.state.json"));require("fs").writeFileSync("share.json",JSON.stringify(s.share_body),{mode:0o600})'
```

Do not replay that old share body after a later edit; observe native/commercial versions again for a new publication. The confirmation retry instead uses the original saved confirmation body, as supported by the confirmation contract.

## Handle refusals and interruptions

Cross-Company/revoked access is refused with 403/404. A stale observed draft version and stale native-editor revision header return 409. Stale company-scoped publish/confirm revisions return 400 `invalid_data`. In this recipe acceptance from changes_requested also returns 400, while a published offer with pending native edits returns 409. These are separate guards. Medusa 2.23.1 can normalize conflicts to `type:"conflict", code:"invalid_state_error"` with a generic message: internal diagnostic names are not guaranteed client JSON codes.

Do not directly convert or delete a negotiation-bound draft and do not use a generic workflow runner to bypass confirmation. Native draft conversion/deletion is outside the negotiation editor facade. Acceptance is the supported conversion entry point and preserves the bound Order identity.

If `prepare` fails or its creation response is lost, the private state marks `creation_inflight:true`. Inspect actual Company Draft orders and the local state before proceeding; native draft creation has no idempotency key in this recipe. Reconcile the actual returned/found draft ID, Company, addressee, lines and shipping; set `prepared:true` and clear `creation_inflight` only after this check. Do not retry creation blindly or invent an ID. If initial sharing's response is lost, read its `/proposal` observation and resume using those actual values; it adopts the same draft.

If native save is interrupted, read merchant negotiation detail and the bound native `/orders/:id/changes` under `/admin/b2b/negotiations/:negotiation_id/native`. Save or cancel the existing native session with the actual observed revision. A late save failure can leave a private commercial revision; cancel does not republish a saved private revision. Do not replay all of `negotiate`, which would duplicate the public discussion. Reconcile its phase first. After an uncertain acceptance, `confirm` reuses `confirm_body` from the state and permits observing the already confirmed result; it never replaces the saved revision in that body.

A killed process may leave `membership_restore_required:true`. Restore only the dedicated fixture with `POST /admin/b2b/companies/:company_id/buyers {customer_id}` and verify membership using the merchant User. Keep state/evidence private, retain the receipt and clean up only recipe-owned resources. State contains synthetic commercial responses, but no tokens.

## Verification scope

The [verification receipt](../recipe-verification.json) identifies the tested Core 1.2.0 and facade 1.0.1 base archives, the executed script, 115 HTTP checks across both recipes, and before/after backend artifact identity. All five commands passed for each recipe; the dedicated fixture memberships and quotation settings were restored. The compared compiled backend contained 460 Core files and 5 files per facade. Historical Core 1.0.5/facade 1.0.0 receipts do not qualify these versions.

This was an isolated synthetic backend with local PostgreSQL/Redis, native local test providers and notification capture. No real PSP, SMTP or funds were used. Identical confirmation replay was executed; no SIGKILL or interrupted-confirmation recovery was executed by this recipe. Browser UI, enterprise roles, load/SLA and general production readiness are outside this receipt. The recipe ran against an existing disposable backend with compared runtime bytes; this is not an independent cold npm consumer or a new registry-resolution qualification.
