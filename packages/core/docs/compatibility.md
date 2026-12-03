# Core 1.0.2 candidate compatibility

[Reference](index.md) · [Installation](installation.md) · [Verification](verification.md)

## Exact target

| Component | Target for this edition |
| --- | --- |
| Medusa and declared native packages | 2.23.1, aligned versions |
| UI | 4.3.1 |
| React / React DOM | 19.3.1, one shared identity in the Admin |
| React Router | 7.18.5 |
| Campaign Node / npm | 24.14.1 / 11.21.3 |
| Database | PostgreSQL, native and Core tables colocated |

`engines.node` sets a declared minimum; it does not certify every permitted Node version. This edition announces no general support for Medusa 2.22, 2.23.0, future versions or prereleases. Do not broaden peers or mix native versions.

## Qualification and compositions

Edition 1.0.2 is a release candidate. Its final receipt must identify the SHA, archives and their hashes, configurations and checks actually passed. Older unit/HTTP counts and screenshots do not replace that receipt. Independent installation, fresh/upgrade/replayed migrations, access refusals, Admin/Store journeys, recovery and performance have separate evidence.

Core provides its pages in the native Medusa Admin. Dashboard 1.0.2 is optional and requires its own tested composition. The `company-shop`, `reseller-portal`, `retail-reseller`, `professional-supplier` and `complete-commerce` scenarios describe test recipes, not enabled Core modes or implicit qualification of every business model. Each add-on/provider retains its own version and scenarios.

## Limits to preserve

- Test providers qualify no real PSP, bank, mandate or webhook.
- PostgreSQL Search does not qualify Medusa Cloud Search.
- The community profile does not prove a licensed Enterprise/RBAC integration; native rules still require configuration and testing.
- Dashboard retains native 2.23.1 Admin RBAC, SSO and audit integrations. Using them requires the corresponding backend services and licenses; this profile does not qualify them.
- CompanyGroups are commercial audiences without hierarchy or inherited permissions. Budgets, departments and approvals require an extension.
- Recovery of a partial Cart→Draft operation is not automatic: [operations](operations.md#cartdraftpreparation-diagnose-a-partial-operation).

## Provenance

Embedded commerce/Admin screens are generated from the Dashboard fork based on official Medusa 2.23.1 sources, with Company adaptations and the host permission context. The [generation record](../upstream/commerce-screens-2.23.1.json) identifies inputs, their hashes and output; notices in `upstream/` preserve applicable licenses. The Draft integration also uses native 2.23.1 source. See the [local quantity fix](draft-number-input-local-delta.md).

## Company workflows and native customizations

Company routes use Core orchestrations to preserve their pricing context on unmodified Medusa. Commercial attributes from the Core extension contract are preserved. A third-party hook registered on a native workflow no longer called by these routes, notably `setShippingOptionsContext`, is not automatically carried over; its integration must be checked for the relevant Company journey. Personal routes remain native.
