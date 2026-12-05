> Local unpublished PALAS candidate: `@b2b/purchase-rules@0.1.1-medusa.2.23.1.0`, host Medusa2.23.1/UI4.3.1. The legacy edition notes below remain historical. This port requires feature-specific acceptance before activation.

# Purchase Rules

> Historical edition: `@b2b/purchase-rules@0.1.0` for Medusa **2.23.0**. Executed component, archive-consumer, HTTP/SQL and browser scenarios and remaining qualification limits are recorded in the compatibility matrix. See [compatibility](compatibility.md) and [installation](installation.md). Historical 2.22.x evidence below remains tied to its original candidate.


Purchase Rules applies a minimum merchandise amount to Company cart checkout. A store default can be replaced for a Company, then replaced for a single cart by an authenticated merchant. Preparation, cart editing and quotation requests remain possible below the threshold. Sales Proposal acceptance and native draft conversion do not acquire this cart minimum.

Read [installation](installation.md), [use cases](use-cases.md), [API](api.md), then [extensions](extensions.md). Check [compatibility](compatibility.md) before adopting. See [data](data.md), [security](security.md), [operations](operations.md), and [release](release.md) for maintaining an installation.

## Scope

This release concerns Company carts, not B2C carts. It does not implement credit limits, order maxima, tier prices, payment terms, quantity increments, a Company hierarchy or a merchant's Sales Proposal workflow. Minimum amounts use major currency units, matching Medusa v2: `100` EUR means EUR 100, not EUR 1.

The calculation is **merchandise after discounts, excluding merchandise taxes and shipping**: native `item_total - item_tax_total`. Store minimums are partitioned by currency; no FX conversion occurs. A missing rule or `null` amount inherits; explicit `0` lifts the inherited minimum. The returned source explains which level won.

## Reading order for this edition

To integrate: this overview → [installation](installation.md) → [API](api.md) → [use cases](use-cases.md). To extend: [data](data.md) → [extensions](extensions.md) → [security](security.md). To troubleshoot or upgrade: [operations](operations.md) → [compatibility](compatibility.md) → [release](release.md). The compatibility matrix distinguishes current executed scenarios, remaining limits and historical evidence.
