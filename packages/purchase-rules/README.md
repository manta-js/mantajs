> Local unpublished PALAS port candidate: `@b2b/purchase-rules@0.1.1-medusa.2.23.1.0`, native Medusa2.23.1/UI4.3.1. Previous edition receipts below do not qualify this port; a dedicated feature recipe remains required before activation.

# Purchase Rules for Medusa

> Historical edition: `@b2b/purchase-rules@0.1.0` for Medusa **2.23.0**. Executed component, archive-consumer, HTTP/SQL and browser scenarios and remaining qualification limits are recorded in the compatibility matrix. See [compatibility](docs/compatibility.md) and [installation](docs/installation.md). Historical 2.22.x evidence below remains tied to its original candidate.


Audited minimum merchandise amounts for Company carts: store defaults, Company overrides and merchant-approved cart exceptions. Requires Manta Core; independent of Sales Proposals, Documents and email providers.

Target Medusa 2.23.0, Core 0.3.0 and Node>=22.22.0. Enforcement requires the fixed Core native checkout hook: read [compatibility](docs/compatibility.md) before adopting. This local candidate is not yet a published/qualified release.

```sh
npm install ./b2b-core-0.3.0.tgz ./b2b-purchase-rules-0.1.0.tgz
```

Register both plugins in the application's existing medusa-config.ts, preserving other options:

```ts
plugins: [
 { resolve: "@mantajs/core", options: {} },
 { resolve: "@b2b/purchase-rules", options: {} },
]
```

Run `npx medusa db:migrate`, build/restart the application, then set a minimum in Admin Purchase rules. Use an authenticated merchant, configured currency and an active Company cart. Amount100 means100 currency units. Store checkout validates merchandise after discounts, excluding taxes and shipping. Blank/null inherits; zero disables the inherited minimum. Configuration never comes from cart metadata.

[Official reference](docs/index.md) · [Full installation](docs/installation.md) · [Reproducible scenarios](docs/use-cases.md) · [API](docs/api.md)
