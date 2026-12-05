# Manta Core 1.0.4 — reference

Release candidate for Medusa **2.23.1**, UI **4.3.1** and React **19.3.1**. Core assigns purchasing resources to a Company while preserving personal Customer accounts. This documentation describes the contract; qualification of the final archive remains subject to the release verdict.

## Integrate

1. Decide the scope with [adoption](adoption.md) and [compatibility](compatibility.md).
2. Install the package using [installation](installation.md).
3. Choose [an integration path](integration-recipes.md), then the [APIs](api.md) and [recipes](use-cases.md).

## Extend and operate

- [Domain](overview.md), [data and invariants](data.md).
- [Shared negotiation engine](negotiation/index.md), [business facades and native editor contracts](negotiation/api.md).
- [Services, workflows and events](extensions.md), [security boundaries](security.md).
- [Delegated native contracts](native-api.md), [routes](routes.md) and [inventory](api-route-inventory.md).
- [B2C/B2B Admin segmentation](segmentation.md).
- [Migrations, recovery and diagnostics](operations.md).
- [Version 1.0.4 and upgrading](release.md), [verification status](verification.md).
- [Agent entry point](agents.md), [documentation manifest](release-manifest.json).

The native Medusa Admin uses Core pages. Manta Dashboard is an optional navigation layer; it grants no permissions and replaces no backend rules. The application owns the storefront, its journeys and its providers.
