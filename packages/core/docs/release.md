# Manta Core 1.0.5

[Reference](index.md) · [Installation](installation.md) · [Compatibility](compatibility.md)

This candidate updates Company, Buyer and native commerce Admin journeys while retaining the public `@mantajs/core` scope and `/admin/b2b` and `/store/b2b` APIs. Core provides its pages with or without Manta Dashboard. The source layout and embedded notices use `upstream/`; applications continue to install the public npm package.

## Maintenance changes from 1.0.4

- Preserves the complete negotiation engine and existing facade 1.0.0 compatibility through their unchanged Core ^1.0.4 range.
- Repeats global merchant authorization before native leaf chains, including negotiation adapters. Ready Cart-to-Draft replay checks original provenance and preserves a later commercial confirmation only through its exact persisted confirmation chain; an uncommitted confirmation returns a conflict without demoting the ready journal.
- Preserves stable customer CSV records across bounded pages. The CSV schema and secret-key refusal already shipped in Core 1.0.4; upgrades from 1.0.3 must follow the compatibility notes.
- Optional Dashboard 1.0.4 repairs configuration installation/ejection and clarifies license scan scope.

## Inherited negotiation changes from 1.0.4

- Core now owns the shared backend negotiation engine. Quotation 1.0.0 and Sales Proposals 1.0.0 activate their business capabilities and Admin screens directly on Core ^1.0.4, without a separate engine plugin.
- Buyer quote requests can be cancelled from requested, prepared, published or changes-requested states, including after expiry. Client refusal uses the same terminal cancellation. The record, native draft, links and history remain available. Acceptance and native payment status are distinct.
- Native pending edits preserve the published offer until committed; confirmation refuses pending changes before payment preparation. Commercial mutations also refuse a converted native order or unresolved financial commitments after an interrupted confirmation, preserving the original state for explicit operational recovery. See [operations](operations.md).

## Inherited changes from 1.0.2

- Company detail supports creating a guest Buyer contact and explicitly attaching an existing Customer. Guest creation does not create authentication credentials or transfer membership on later Store registration. Native address defaults survive editing. Membership is managed from Company Buyers rather than a separate Customer widget.
- Company/group offer targeting is available during native price-list and promotion creation. Campaign context remains persisted when a campaign is empty; campaign budget/dates remain native, while targeting belongs to each promotion. Cross-context associations and foreign/shared rule mutations are refused.
- Company lists, native/B2B global search, selectors and order lists preserve server-side scope. Admin Order lists retain the native default of 15; request `fields=+email` when the response must include email.
- Admin forms and keyboard navigation use native Medusa components. Company context widgets are restricted to business order pages. Manta Dashboard remains an optional navigation composition, with separate qualification and the [native product-creation limitation](compatibility.md#native-admin-product-creation-limitation) recorded explicitly.
- Company returns support partial receipts. Further receipts retain previously received quantities; only normal (undamaged) quantities return to stock.

## Upgrade from 1.0.2

1. Back up the database, configuration and lockfile, then restore and rehearse on an isolated copy. Retain the previous application and its exact archives for an operational rollback.
2. Install `@mantajs/core@1.0.5` with the declared Medusa 2.23.1 peers. Update optional Dashboard separately to its matching version.
3. Run `npx medusa db:migrate`, then repeat it to verify idempotence in the isolated copy. Check existing Company, Buyer, Customer, addresses and Cart/Order links and fields. Campaign context adds persistence; do not infer missing legacy context or reassign mixed campaigns automatically.
4. Run `npx medusa build` and execute the affected Company/Buyer, campaigns/offers, Draft/Order and native personal journeys. Verify refusals as well as successful persisted changes, with and without Dashboard where applicable.

For upgrades from 1.0.1 or earlier, 1.0.2 retired the informative Sales Representative assignment and its API/model/User links. `Migration20261202230000` drops only `b2b_sales_representative`, without `CASCADE`; rollback recreates an empty table and cannot restore removed rows. Preserve/export required historical assignments before migration. This removal neither replaces native User permissions nor changes Buyer purchasing rights. See [migration limits](operations.md#remove-old-merchant-assignments-102).

The documentation describes the candidate and reproducible contracts. Its final archive receipt must identify source, hashes, dependency graph, installation, migrations and executed results. Earlier qualification does not automatically transfer to 1.0.5, and this page does not announce npm publication or production readiness.

Core uses [MIT](../LICENSE), retaining embedded Medusa notices in [upstream](../upstream/README.md).

Core 1.0.5 is the current local candidate. Its negotiation engine adds terminal retained RFQ cancellation, reversible native pending edits and native linked-order payment display. Quotation/Sales Proposals 1.0.0 require Core ^1.0.4; public Dashboard 1.0.4 is updated. Current-edition qualification is pending. Existing 1.0.3 receipts/manifests retain their original source hashes and do not qualify this archive.
