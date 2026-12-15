# Data, relationships and invariants

[Reference](index.md) · [Extensions](extensions.md) · [Migrations](operations.md)

The module resolves as `b2b_core`. Its fifteen models have Medusa IDs, timestamps and soft deletion. The attributes below describe the current candidate's business contract; distributed TypeScript declarations describe generated types. Native Customer and User records remain separate from Company and Buyer; authentication and passwords remain native Medusa responsibilities.

| Model | Business fields and invariants |
| --- | --- |
| Company (`b2b_company`, `bcomp`) | `name`, unique `slug`, `currency_code` (default `eur`), `status=active/suspended`, nullable `metadata`. No `email`, `phone`, parent or subsidiary. |
| CompanyAddress (`b2b_company_address`, `bcaddr`) | `company_id`, `kind=billing/shipping`, `label`, names, recipient company, address lines, city, postal code, country, nullable province/phone, nullable metadata, `is_default_shipping`. At most one live billing address and one live default shipping address per Company. |
| Buyer (`b2b_buyer`, `bbuyer`) | `company_id`, `customer_id`, `active`, nullable `revoked_at`. Unique company/person pair; revoke by deactivation, reactivate the same link. The revocation cutoff rejects older invitation tokens even after regrant. `role=admin/employee` (default Admin) belongs to this pair, not Customer. See [Company roles](guides/en/company-roles.md). |
| CartContext (`b2b_cart_context`, `bcctx`) | Unique `cart_id`, `company_id`, creator `customer_id`, `origin`. One assignment per cart. |
| OrderContext (`b2b_order_context`, `boctx`) | Unique `order_id`, `company_id`, nullable `customer_id`, `origin`, nullable `placed_by_actor_type/id`, `snapshot_version`, `snapshot`. One assignment per order. |
| CompanyGroup (`b2b_company_group`, `bcgrp`) | `name`, nullable description/metadata; nonunique name, static audience without hierarchy, inherited terms or access permissions. |
| CompanyGroupMembership (`b2b_company_group_membership`, `bcgmem`) | `company_id`, `company_group_id`; unique live pair, Companies can belong to several groups. |
| CommerceSetting (`b2b_commerce_setting`, `bcset`) | Unique `scope` and `mode=mixed/b2b_only`; persistent Store access policy and Admin presentation setting; it grants no Company permissions. |
| OrderPlacement (`b2b_order_placement`, `bplace`) | `company_id`, nullable historical `customer_id`, nullable `cart_id`/`order_id`, `origin`. Durable Company provenance journal; the order link remains live after success. |
| CartDraftPreparation (`b2b_cart_draft_preparation`, `bcdp`) | Company, cart, merchant, unique reserved native draft ID, request hash, `copy/transfer` mode, state and source snapshot. See preparation below. |
| CartHold (`b2b_cart_hold`, `bchold`) | Unique live `cart_id`, indexed `company_id`, `holder_module`, `holder_ref`, `state=pending/committed/released` (default pending), `held_at`, nullable `committed_at`/`released_at`. One row per cart; see [purchase hold](#cart-purchase-hold). |
| CampaignContext (`b2b_campaign_context`, `bcampctx`) | Unique live native `campaign_id`, `commerce_type=b2b/b2c`; persists campaign segmentation, including empty campaigns. Targeting remains on native Promotions. |
| AdmissionRequest (`b2b_admission_request`, `badm`) | Native `customer_id`, legal-identity `fingerprint`, `status=pending/approved/rejected`, `payload`, nullable `company_id`, reviewer/time/reason. One live pending request per fingerprint; pending records confer no Company access. |
| CompanyInvitation (`b2b_company_invitation`, `binv`) | Company/email, assigned `role=admin/employee` (default Admin), unique `token_hash`, `token_issued_at`, status, chosen lifetime/expiry, initial creator, latest issuer and revoker with native actor types/timestamps, acceptance Customer/time and delivery status/attempts/error. Legacy latest/revocation actors remain unknown rather than being inferred. The raw secret is not persisted here. Acceptance consumes the invitation and creates/reactivates the matching Customer's Buyer. |
| AdmissionSetting (`b2b_admission_setting`, `badms`) | Singleton `default`: `registration_mode=review/immediate/invitation_only` (default review), `invitations_enabled=true`, legacy email-delivery `enabled=false`, nullable `accept_url`. Email enablement and issuance are separate policies. |

`origin` is `store`, `admin`, `import`, `system` or `legacy`. `placed_by_actor_type` is `customer`, `user` or `system`. These fields describe provenance; they grant no permission. Old contexts receive `legacy`, without inventing an actor.

## Ownership and native links

Company owns addresses, buyers, cart_contexts, order_contexts and group_memberships. The internal relation name is `owning_company` with FK `company_id`; the address field `company` remains printable text. CompanyGroup owns `memberships`.

Read-only links connect Buyer–Customer, CartContext–Cart and OrderContext–Order in both directions. Native aliases are `customer.b2b_buyers`, `cart.b2b_context`, `order.b2b_context`. They reuse stored IDs; a Query link is not an HTTP access check.

FKs to Company use `ON DELETE RESTRICT`. Historical constraints added as `NOT VALID` protect new writes without erasing old anomalies; validation requires an explicit operation. Uniqueness constraints and transactional locks protect billing, default shipping and attribution, including against some concurrent CRUD writes.

## Attribution and snapshot

A shared cart retains its creator when a colleague takes over. OrderContext distinguishes that initiator from the first placement actor. `Order.customer_id` and `OrderPlacement.customer_id` can therefore still identify the historical cart creator, even after revocation. The currently authorized actor placing the order is retained in `OrderContext.placed_by_actor_type/id`: do not use the other fields as proof of that identity. The integrated recipe took over B’s cart with colleague A after revoking B, then verified all three values in the database. A merchant order may have no Customer: no artificial person is created to represent Company.

Repeated attachment to the same Company returns the existing context. Reassignment to another Company is refused. The snapshot and initiator are not overwritten on retry; a missing actor can be initialized once under lock. Use attachment methods rather than CRUD to preserve these guarantees.

The version 1 snapshot contains Company identity (`id`, `name`, `slug`, `currency_code`), native transaction addresses and `contact_email`. Items, taxes, captures, refunds and stock remain native. Updating Company or its addresses does not rewrite a placed order. For a Draft, the attribution snapshot dates from creation; current contact details/amounts remain those of the draft Order.

Suspension blocks subsequent buyer actions; orders and merchant actions remain available according to native permissions. Revoking a Buyer does not delete history. Removing Company from a group affects subsequent recalculations, not placed Order amounts. No public DELETE is provided for a Company with transactions.

## Cart purchase hold

CartHold is a generic hold: Core depends on no holder module (proposition or otherwise). The `holder_module` + `holder_ref` pair identifies the holder; only that pair advances its row. Exposed purchase state is `open` (no row or a `released` row), `held` (`pending`) or `transferred` (`committed`).

- `company_id` (indexed text, no FK or Query link) is checked against CartContext in the transaction: an unattributed cart or one assigned to another Company is refused (403); a missing Company gives 404.
- Another holder of a `pending` row receives 409 `cart_held`. The same holder replays without a new write (`created:false`), including after commit.
- `committed` is terminal: no release or new hold (409 `cart_transferred`).
- A new holder reuses a `released` row in place (`created:true`, same ID); live uniqueness on `cart_id` remains true. A commit after release gives 409 `cart_hold_released`.
- Every transition takes the `b2b-cart:{cart_id}` advisory lock and rereads the row; the partial unique index also protects against a concurrent INSERT.

As with other Core models, CRUD generated by `MedusaService` (`createCartHolds`, `updateCartHolds`, `deleteCartHolds`…) consists of trusted backend primitives without HTTP routes. It does not enforce these invariants. Server code places a hold through `holdCompanyCart` under the `cart_id` lock. It advances the hold through `commitHold` and `releaseHold`, and reads it through `getPurchaseState`. It mutates a B2B cart through locked Core wrappers or hooked native mutators ([extensions](extensions.md), [security](security.md#purchase-holds-and-lock-order)). The handwritten `Migration20261116120000` is additive; it rewrites no existing cart, which remains `open`. The module distributes its ORM snapshot with migrations. Before generating another schema change, compare that snapshot, the models and a migrated test database; reject any migration that removes existing holds or journals.

## Personal data

Customer/User IDs, names, addresses, transaction contacts and snapshots may be personal data. The Company index contains active-member contact projections for merchant search; these internal fields are neither retrievable nor intended for the Store. Responses remain private. Core provides no universal retention, anonymization or legal erasure policy: the operator defines retention periods, access and exports while preserving applicable order obligations. Revocation or soft deletion does not automatically erase snapshots, backups or logs.

Admission payloads and invitation email/history also contain personal data. Store team lists expose the limited member/invitation projections in [admission](admission.md), never token hashes or internal actor identifiers. Native Notification delivery data can contain private acceptance links; restrict its access and retention as credential-bearing data.

## CartDraftPreparation

Core-owned `b2b_cart_draft_preparation` records Company/cart/merchant, reserved unique native draft ID, request hash, copy/transfer mode, state and a JSON source snapshot. IDs derive from the idempotency scope; the raw key is not a lookup grant. Source contact/address data follows the same retention and backup policy as the cart/order. Migration20261124120000 adds only this table and its indexes. Its down migration deletes this journal; it does not undo created orders or committed cart holds. Rollback therefore requires reconciliation, not simply dropping the table. Never remove the journal while unfinished transfers depend on it.

`CartDraftPreparation.state` does not replace native-write integrity: an existing Order with a non-`ready` journal still requires reconciliation and replay refuses with `needs_recovery`. A `ready` result requires a v1 server completion receipt, intact attribution and placement and, in `transfer` mode, a consistent terminal hold. The receipt records workflow completion, initial promotion processing and transfer commit; it is written atomically with `ready`. Promotions may legitimately change afterward. A historical `ready` without that receipt is not treated as success and requires operator reconciliation, without automatic migration. Optional `customer_id` selection identifies an active Buyer and forms part of request identity; it does not rewrite the cart creator. Deleting a journal or hold is never a native cancellation.

## Company role migration

Core 1.1.0-alpha.3 adds non-null `role` columns to Buyer and CompanyInvitation with default `admin` and database constraints for `admin`/`employee`. Existing links and pending invitations preserve their prior Admin authority; no Customer identity, membership status or invitation acceptance is fabricated. A role change takes the Company row lock, verifies the current active manager and target, and refuses demotion of the last active Admin. Removing these columns would silently widen Employee access, so automatic down migration is refused and requires explicit membership reconciliation.
