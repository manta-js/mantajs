# Core candidate compatibility

[Reference](index.md) · [Installation](installation.md) · [Verification](verification.md)

## Exact target

| Component | Target for this edition |
| --- | --- |
| Medusa and declared native packages | 2.23.1, aligned versions |
| UI | 4.3.1 |
| React / React DOM | 19.3.1, one shared identity in the Admin |
| React Router | 7.18.5 |
| Qualification Node / npm | 24.14.1 / 11.21.3 |
| Database | PostgreSQL, native and Core tables colocated |

`engines.node` sets a declared minimum; it does not certify every permitted Node version. This edition announces no general support for Medusa 2.22, 2.23.0, future versions or prereleases. Do not broaden peers or mix native versions.

## Qualification and compositions

This source documents the unreleased Core 1.1.0 candidate, including [admission and team invitations](admission.md). Core 1.0.5 is the historical npm release; its distribution identity, release manifest, counts and screenshots remain tied to that version and do not certify this candidate.

Core provides its pages, including Admission requests, Invitations and company commerce settings, in the native Medusa Admin. Dashboard is optional: 1.0.4 belongs to the published composition, while 1.0.5 is an unreleased candidate requiring its own tested composition. The `company-shop`, `reseller-portal`, `retail-reseller`, `professional-supplier` and `complete-commerce` scenarios describe test recipes, not enabled Core modes or implicit qualification of every business model. Each add-on/provider retains its own version and scenarios.

## Limits to preserve

- Test providers qualify no real PSP, bank, mandate or webhook.
- PostgreSQL Search does not qualify Medusa Cloud Search.
- The community profile does not prove a licensed Enterprise/RBAC integration; native rules still require configuration and testing.
- Dashboard retains native 2.23.1 Admin RBAC, SSO and audit integrations. Using them requires the corresponding backend services and licenses; this profile does not qualify them.
- CompanyGroups are commercial audiences without hierarchy or inherited permissions. Company purchasing budgets, departments and purchase approvals require an extension; merchant review of Company applications is included.
- Recovery of a partial Cart→Draft operation is not automatic: [operations](operations.md#cartdraftpreparation-diagnose-a-partial-operation).

## Native Admin product creation limitation

An isolated unmodified Medusa 2.23.1 Admin baseline, without Core or Manta Dashboard, reproduced duplicate **Create Product** dialogs marked `aria-hidden`, preventing the tested accessible-role/keyboard creation journey. Pointer interaction may still work; that baseline does not establish that every product creation method fails or qualify a pointer-only workaround. Manta Dashboard corrects the duplicate mounting; the default native Medusa Admin without Manta Dashboard retains this accessibility limitation. The failed native accessible journey remains a failure for this release.

## Provenance

Embedded commerce/Admin screens are generated from the Dashboard fork based on official Medusa 2.23.1 sources, with Company adaptations and the host permission context. The [generation record](../upstream/commerce-screens-2.23.1.json) identifies inputs, their hashes and output; notices in `upstream/` preserve applicable licenses. The Draft integration also uses native 2.23.1 source. See the [local quantity fix](draft-number-input-local-delta.md).

## Company workflows and native customizations

Company routes use Core orchestrations to preserve their pricing context on unmodified Medusa. Commercial attributes from the Core extension contract are preserved. A third-party hook registered on a native workflow no longer called by these routes, notably `setShippingOptionsContext`, is not automatically carried over; its integration must be checked for the relevant Company journey. Personal routes remain native.

### Company Search initialization on Medusa 2.23.1

The Company subscriber uses public Search methods `listIndexes` and `ingest`. During first initialization, `listIndexes` returns `pending` both before and during data loading. To distinguish these states, Core reads, without modifying, `search_index.active_version` and the current `search_index_version.status`, joined by `search_index_id` and ordered by `version`. This read depends on the pinned native schema.

Native `search/dist/utils/seeding.js` records `building` before its first graph read. A mutation committed before this transition is included in the full load. Thereafter, Core waits up to 30 seconds for an active version, then awaits native ingestion. An activation timeout or provider error rejects the subscriber so the native queue can retry; it is not reported as success. Initial loading runs in the background, so the HTTP response does not wait for indexing. Once native Search is configured and initialized, this subscriber needs no additional host configuration, extra model, outbox or framework patch. The Company directory itself requires Search; see [installation](installation.md). Review this schema and ordering contract when upgrading Medusa.
