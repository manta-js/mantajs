# Sales Proposals

[Coordinated Beta features and migration limits](beta-1.md)



Read [overview](overview.md) to choose the plugin, then [installation](installation.md), [use cases](use-cases.md), and [API](api.md). Developers extending it should read [extensions](extensions.md) and [security](security.md). Operators should read [operations](operations.md), [compatibility](compatibility.md), and [release](release.md).

This package is a business facade of the negotiation backend included in Core 1.1.0-alpha.3. It does not own a second set of tables. [Data ownership](data.md) explains migration.

## Reading order for this edition

To integrate: [overview](overview.md) → [installation](installation.md) → [API](api.md) → [use cases](use-cases.md). To extend: [data](data.md) → [extensions](extensions.md) → [security](security.md). To troubleshoot or upgrade: [operations](operations.md) → [compatibility](compatibility.md) → [release](release.md). The compatibility matrix distinguishes current executed scenarios, remaining limits and historical evidence.

## Edition 1.1.0-alpha.3

This source targets exact Core `1.1.0-alpha.3` and `@mantajs/sales-proposals@1.1.0-alpha.3`. Final archive and registry qualification remain pending. [Historical 1.0.0 documentation](https://docs.mantajs.com/releases/sales-proposals/1.0.0/r2/docs/index.md) retains its original scope.

## Historical HTTP recipe verification

These historical public HTTP recipes passed 115 checks against the compared Core 1.1.0/facade 1.0.2 runtime. The [scoped receipt](recipe-verification.json) identifies the tested base archives and script; it does not qualify cold npm installation, browser UI, final documentation resealing or registry publication. Historical Core 1.0.5/facade 1.0.0 results remain separate.

- [Customer RFQ](recipes/customer-rfq.md)
- [Merchant Sales Proposal](recipes/merchant-sales-proposal.md)

These scripts use only public HTTP routes. Replay and refusal checks do not imply real interrupted-transfer recovery or external provider qualification.
