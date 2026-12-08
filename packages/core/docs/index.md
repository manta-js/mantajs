# Manta Core 1.0.5 — reference

Reference for Medusa **2.23.1**, UI **4.3.1** and React **19.3.1**. Core assigns purchasing resources to a Company while preserving personal Customer accounts. This reference describes the published runtime. The distribution identity links its exact npm archive; this web revision changes documentation only.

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
- [Version 1.0.5 and upgrading](release.md), [verification status](verification.md).
- [Agent entry point](agents.md), [documentation manifest](release-manifest.json).

The native Medusa Admin uses Core pages. Manta Dashboard is an optional navigation layer; it grants no permissions and replaces no backend rules. The application owns the storefront, its journeys and its providers.

## Documentation revision2

[Published runtime identity](https://mantajs.com/releases/core/1.0.5/r2/distribution.json). This maintained web edition corrects pre-publication wording. [The original npm documentation](https://mantajs.com/releases/core/1.0.5/r1/docs/index.md) remains unchanged.

## Complete HTTP recipes

These HTTP recipes passed on the exact published Core1.0.5 and facade1.0.0 archives; read the [execution receipt](recipe-verification.json) for checks and limits.

- [Customer RFQ](recipes/customer-rfq.md)
- [Merchant Sales Proposal](recipes/merchant-sales-proposal.md)

These scripts use only public HTTP routes. Replay and refusal checks do not imply real interrupted-transfer recovery or external provider qualification.
