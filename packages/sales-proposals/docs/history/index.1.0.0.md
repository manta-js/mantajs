> Historical notes relocated into this candidate’s history. Local links open the current reference for navigation; use the original version’s registry archive for its exact documentation and behavior.

# Sales Proposals



Read [overview](../overview.md) to choose the plugin, then [installation](../installation.md), [use cases](../use-cases.md), and [API](../api.md). Developers extending it should read [extensions](../extensions.md) and [security](../security.md). Operators should read [operations](../operations.md), [compatibility](../compatibility.md), and [release](../release.md).

This package is a business facade of the negotiation backend included in Core 1.0.4. It does not own a second set of tables. [Data ownership](../data.md) explains migration.

## Reading order for this edition

To integrate: [overview](../overview.md) → [installation](../installation.md) → [API](../api.md) → [use cases](../use-cases.md). To extend: [data](../data.md) → [extensions](../extensions.md) → [security](../security.md). To troubleshoot or upgrade: [operations](../operations.md) → [compatibility](../compatibility.md) → [release](../release.md). The compatibility matrix distinguishes current executed scenarios, remaining limits and historical evidence.

## Documentation revision2

[Published runtime identity](https://mantajs.com/releases/sales-proposals/1.0.0/r2/distribution.json). This maintained web edition corrects pre-publication wording. [The original npm documentation](https://mantajs.com/releases/sales-proposals/1.0.0/r1/docs/index.md) remains unchanged.

## Complete HTTP recipes

These HTTP recipes passed on the exact published Core1.0.5 and facade1.0.0 archives; read the [execution receipt](../recipe-verification.json) for checks and limits.

- [Customer RFQ](../recipes/customer-rfq.md)
- [Merchant Sales Proposal](../recipes/merchant-sales-proposal.md)

These scripts use only public HTTP routes. Replay and refusal checks do not imply real interrupted-transfer recovery or external provider qualification.
