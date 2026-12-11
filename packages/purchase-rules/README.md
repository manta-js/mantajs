# Manta Purchase Rules

Local unpublished `@mantajs/purchase-rules@1.0.0` candidate for Medusa2.23.1 / Manta Core1.1.0. Runtime and archive acceptance are required before release.

B2B product minimum quantities, minimum merchandise order amounts, overlapping company/group lists, and audited merchant cart exceptions. Uses native Medusa Admin components. No credit, payment terms, quantity increments or B2C restrictions.

[Reference](docs/index.md) · [Installation](docs/installation.md) · [API](docs/api.md) · [French overview](docs/fr.md)

Product minimum defaults to1. The lowest applicable targeted list wins, regardless of group size. Explicit product/store defaults are fallback values used only when no targeted list has a value. Null inherits; amount0 disables. Order amounts are major currency units after discounts, excluding taxes and shipping; no rule means no minimum.

Quantity is aggregated per product across variants and checked on resulting B2B cart add/update and purchase validation. Core must supply the public `cart.items.update` proposed-items contract. This plugin never silently corrects quantities. Amount minimums apply to Company cart checkout; native negotiated Draft/Order amount enforcement remains outside this candidate's contract.

Installation and compatibility details below describe a candidate, not an available npm release. Existing policy audit data is preserved.
