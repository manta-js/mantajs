> Local unpublished PALAS port candidate: `@b2b/weight-shipping@0.2.1-medusa.2.23.1.0`, native Medusa2.23.1/UI4.3.1. Previous edition receipts below do not qualify this port; a dedicated feature recipe remains required before activation.

# Weight Shipping 0.2.0

> Historical edition: `@b2b/weight-shipping@0.2.0` for Medusa **2.23.0**. Executed component, archive-consumer, HTTP/SQL and browser scenarios and remaining qualification limits are recorded in the compatibility matrix. See [compatibility](docs/compatibility.md) and [installation](docs/installation.md). Historical 2.22.x evidence below remains tied to its original candidate.


Calculate local country × physical-weight shipping prices from immutable tariff revisions. This independent plugin supplies a calculated Fulfillment provider and merchant tariff editor. No carrier service, label purchase, volumetric calculation or exchange-rate conversion is included.

Requires Node `>=22.22.0` and the exact native peers in [compatibility](docs/compatibility.md). This edition declares Medusa 2.23.0; the compatibility matrix records the host integration scenarios and limits. No npm publication is claimed.

## Quickstart in your Medusa application

Obtain the compiled local archive and checksum. Set `PLUGIN_ARCHIVE` to that archive; install Core's local archive together when required (Core 0.3.0 for Company Payment Options and Consignment).

```sh
export PLUGIN_ARCHIVE=/absolute/path/to/plugin.tgz
npm install "$PLUGIN_ARCHIVE"
```

Merge this into `medusa-config.ts` while preserving host database/HTTP configuration and other providers:

```ts
plugins: [{ resolve: "@b2b/weight-shipping", options: {} }],
modules: [{
  resolve: "@medusajs/medusa/fulfillment",
  dependencies: ["query", "weight_shipping"],
  options: { providers: [{ resolve: "@b2b/weight-shipping/providers/weight-shipping", id: "weight" }] },
}],
```


Fulfillment runs in an isolated module container: both `query` and `weight_shipping` dependencies above are required. Enable `weight-shipping_weight` on a native stock location. Create a fulfillment set, service zone countries, shipping profile and a **Calculated** shipping option; choose a published grid from the native Fulfillment option selector. Native zones determine eligibility; tariff zones determine price. They are configured separately.

No plugin/provider options are required. Shipping option data is `{rate_card_id,version_id?}`; a version pin belongs to trusted server configuration. Retain other providers in the host. The bundled `compat/@medusajs+core-flows+2.22.1.patch` targets **2.22.1 only** and is not a patch recipe for 2.22.5 or 2.23.0. Do not apply it blindly after upgrading; inspect native draft behavior on the actual target. The plugin does not patch dependencies on startup.

```sh
npx medusa db:migrate
npx medusa user -e admin@example.test -p 'replace-with-a-local-test-password'
npx medusa build
npx medusa develop
```

For Consignment, run the required constraint installer after migrations and before first use as described above. Follow [installation](docs/installation.md) for all prerequisites and local peer archives, then run a [synthetic use case](docs/use-cases.md). The host owns PostgreSQL, HTTP secrets, native module configuration and real provider setup.

The complete offline reference starts at [docs/index.md](docs/index.md): API and middleware, data, exports, security, operations and release limits. No private workspace, demo server or source monorepo is required.
