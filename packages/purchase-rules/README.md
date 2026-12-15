# Manta Purchase Rules

[Coordinated Beta features and migration limits](docs/beta-1.md)

Local unpublished `@mantajs/purchase-rules@1.1.0-alpha.3` candidate for Medusa2.23.1 / Manta Core 1.1.0-alpha.3 candidate. Runtime and archive acceptance are required before release.

B2B per-variant quantity multiples, minimum merchandise order amounts, overlapping company/group lists, and audited merchant cart exceptions. Uses native Medusa Admin components. No credit, payment terms or B2C restrictions. Prices and stocks remain per unit.

[Reference](docs/index.md) · [Installation](docs/installation.md) · [API](docs/api.md) · [French overview](docs/fr.md)

The quantity multiple defaults to1 per variant. The lowest applicable targeted list wins, regardless of group size. Explicit product/store defaults are fallback values used only when no targeted list has a value. Null inherits; amount0 disables. Order amounts are major currency units after discounts, excluding taxes and shipping; no rule means no minimum.

Quantity is summed only for identical variants and must be divisible by the effective lot size on resulting B2B cart add/update and purchase validation. A lot of2 accepts2/4/6; variants cannot be mixed to satisfy a lot. Core must supply the public `cart.items.update` proposed-items contract. This plugin never silently corrects quantities. Amount minimums apply to Company cart checkout and Store Buyer placement of accepted negotiated offers through Core’s typed native Draft gateway. Company Buyer Admin and Employee both respect these checks; Cart waivers do not apply to Drafts. Privileged merchant User manual Admin Draft/Order workflows remain explicit operations outside the Buyer autonomy contract.

Installation and compatibility details below describe a candidate, not an available npm release. Existing policy audit data is preserved.

The coordinated 1.1.0-alpha.3 candidate changes quantity eligibility from earlier product-minimum editions to independent variant multiples. Existing product rules are inherited separately by each variant; audit rows remain intact. This behavioral upgrade requires explicit cart requalification; it does not create bundles or combined-variant minimums. [Migration from 1.x](docs/migration-2.md) describes the changed cart behavior. Order amount minimums are unchanged.
