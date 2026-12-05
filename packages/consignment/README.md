> Local unpublished PALAS port candidate: `@b2b/consignment@0.7.1-medusa.2.23.1.0`, native Medusa2.23.1/UI4.3.1. Previous edition receipts below do not qualify this port; a dedicated feature recipe remains required before activation.

# Consignment 0.7.0

> Historical edition: `@b2b/consignment@0.7.0` for Medusa **2.23.0**. Executed component, archive-consumer, HTTP/SQL and browser scenarios and remaining qualification limits are recorded in the compatibility matrix. See [compatibility](docs/compatibility.md) and [installation](docs/installation.md). Historical 2.22.x evidence below remains tied to its original candidate.


Manage company deposit stores, deposits, reported sales, unsold returns and audited stock counts. Core supplies companies; native Inventory remains the sole current-stock authority. Native Fulfillment owns logistics dates and native Order/Pricing owns reported sales prices.

Requires Node `>=22.22.0` and the exact native peers in [compatibility](docs/compatibility.md). This edition declares Medusa 2.23.0; the compatibility matrix records the host integration scenarios and limits. No npm publication is claimed.

## Quickstart in your Medusa application

Obtain the compiled local archive and checksum. Set `PLUGIN_ARCHIVE` to that archive; install Core's local archive together when required (Core 0.3.0 for Company Payment Options and Consignment).

```sh
export PLUGIN_ARCHIVE=/absolute/path/to/plugin.tgz
export CORE_ARCHIVE=/absolute/path/to/core-0.3.0.tgz
npm install "$CORE_ARCHIVE" "$PLUGIN_ARCHIVE"
```

Merge this into `medusa-config.ts` while preserving host database/HTTP configuration and other providers:

```ts
plugins: [
  { resolve: "@mantajs/core", options: {} },
  { resolve: "@b2b/consignment", options: {} },
],
modules: [{
  resolve: "@medusajs/medusa/fulfillment",
  options: { providers: [{ resolve: "@medusajs/medusa/fulfillment-manual", id: "manual" }] },
}],
```


Core peer is **0.3.0** in this edition. Historical Core 0.1.1 / Medusa 2.22.1 examples are not current installation pins. After migrating run:

```sh
npx medusa exec ./node_modules/@b2b/consignment/.medusa/server/src/scripts/install-constraints.js
```

This required command enforces one current Company for each consignment location in the native Module Link. Prepare an active EUR Company, addressed Stock Locations, default warehouse and sales channel, an EUR Region, EUR native prices and `manual_manual`. Variants must manage inventory and map to exactly one Inventory item with `required_quantity:1`; provision native levels at both movement locations. Bundles and shared mappings are refused. Deposit stores must have no online shipping or web sales-channel association. Active/EUR Company requirements are not fully enforced by store attachment: the host must enforce them.

No plugin options beyond `{}` are defined. All actors are merchant Users; no buyer portal is provided.

```sh
npx medusa db:migrate
npx medusa user -e admin@example.test -p 'replace-with-a-local-test-password'
npx medusa build
npx medusa develop
```

For Consignment, run the required constraint installer after migrations and before first use as described above. Follow [installation](docs/installation.md) for all prerequisites and local peer archives, then run a [synthetic use case](docs/use-cases.md). The host owns PostgreSQL, HTTP secrets, native module configuration and real provider setup.

The complete offline reference starts at [docs/index.md](docs/index.md): API and middleware, data, exports, security, operations and release limits. No private workspace, demo server or source monorepo is required.
