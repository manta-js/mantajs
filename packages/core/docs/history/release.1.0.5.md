> Historical notes relocated into this candidate’s history. Local links open the current reference for navigation; use the original version’s registry archive for its exact documentation and behavior.

# Manta Core 1.0.5

[Reference](../index.md) · [Installation](../installation.md) · [Compatibility](../compatibility.md)

These are the historical published Core 1.0.5 release notes. The current source is the unreleased 1.1.0 candidate; its [Company admission and invitations](../admission.md) extend this baseline. The 1.0.5 release identity and receipts below do not describe or certify a 1.1.0 publication.

This release updates Company, Buyer and native commerce Admin journeys while retaining the public `@mantajs/core` scope and `/admin/b2b` and `/store/b2b` APIs. Core provides its pages with or without Manta Dashboard. The source layout and embedded notices use `upstream/`; applications continue to install the public npm package.

## Maintenance changes from 1.0.4

- Preserves the complete negotiation engine and existing facade 1.0.0 compatibility through their unchanged Core ^1.0.4 range.
- Repeats global merchant authorization before native leaf chains, including negotiation adapters. Ready Cart-to-Draft replay checks original provenance and preserves a later commercial confirmation only through its exact persisted confirmation chain; an uncommitted confirmation returns a conflict without demoting the ready journal.
- Preserves stable customer CSV records across bounded pages. The CSV schema and secret-key refusal already shipped in Core 1.0.4; upgrades from 1.0.3 must follow the compatibility notes.
- Optional Dashboard 1.0.4 repairs configuration installation/ejection and clarifies license scan scope.

## Inherited negotiation changes from 1.0.4

- Core now owns the shared backend negotiation engine. Quotation 1.0.0 and Sales Proposals 1.0.0 activate their business capabilities and Admin screens directly on Core ^1.0.4, without a separate engine plugin.
- Buyer quote requests can be cancelled from requested, prepared, published or changes-requested states, including after expiry. Client refusal uses the same terminal cancellation. The record, native draft, links and history remain available. Acceptance and native payment status are distinct.
- Native pending edits preserve the published offer until committed; confirmation refuses pending changes before payment preparation. Commercial mutations also refuse a converted native order or unresolved financial commitments after an interrupted confirmation, preserving the original state for explicit operational recovery. See [operations](../operations.md).

## Inherited changes from 1.0.2

- Company detail supports creating a guest Buyer contact and explicitly attaching an existing Customer. Guest creation does not create authentication credentials or transfer membership on later Store registration. Native address defaults survive editing. Membership is managed from Company Buyers rather than a separate Customer widget.
- Company/group offer targeting is available during native price-list and promotion creation. Campaign context remains persisted when a campaign is empty; campaign budget/dates remain native, while targeting belongs to each promotion. Cross-context associations and foreign/shared rule mutations are refused.
- Company lists, native/B2B global search, selectors and order lists preserve server-side scope. Admin Order lists retain the native default of 15; request `fields=+email` when the response must include email.
- Admin forms and keyboard navigation use native Medusa components. Company context widgets are restricted to business order pages. Manta Dashboard remains an optional navigation composition, with separate qualification and the [native product-creation limitation](../compatibility.md#native-admin-product-creation-limitation) recorded explicitly.
- Company returns support partial receipts. Further receipts retain previously received quantities; only normal (undamaged) quantities return to stock.

## Upgrade from 1.0.2

1. Back up the database, configuration and lockfile, then restore and rehearse on an isolated copy. Retain the previous application and its exact archives for an operational rollback.
2. Install `@mantajs/core@1.0.5` with the declared Medusa 2.23.1 peers. Update optional Dashboard separately to its matching version.
3. Run `npx medusa db:migrate`, then repeat it to verify idempotence in the isolated copy. Check existing Company, Buyer, Customer, addresses and Cart/Order links and fields. Campaign context adds persistence; do not infer missing legacy context or reassign mixed campaigns automatically.
4. Run `npx medusa build` and execute the affected Company/Buyer, campaigns/offers, Draft/Order and native personal journeys. Verify refusals as well as successful persisted changes, with and without Dashboard where applicable.

For upgrades from 1.0.1 or earlier, 1.0.2 retired the informative Sales Representative assignment and its API/model/User links. `Migration20261202230000` drops only `b2b_sales_representative`, without `CASCADE`; rollback recreates an empty table and cannot restore removed rows. Preserve/export required historical assignments before migration. This removal neither replaces native User permissions nor changes Buyer purchasing rights. See [migration limits](../operations.md#remove-old-merchant-assignments-102).

The published runtime was qualified separately from this documentation revision. Read distribution.json for its exact archive identity and installation limits.

Core uses [MIT](../../LICENSE), retaining embedded Medusa notices in [upstream](../../upstream/README.md).

Core1.0.5, Quotation1.0.0 and SalesProposals1.0.0 are published on npm. The shared engine belongs to Core and each facade enables its origin. Dashboard1.0.4 is optional. Runtime qualification and archive identity belong to distribution.json; this web revision introduces no runtime changes.
