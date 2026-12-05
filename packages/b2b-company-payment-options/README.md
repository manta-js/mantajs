> Local unpublished PALAS port candidate: `@b2b/company-payment-options@0.2.1-medusa.2.23.1.0`, native Medusa2.23.1/UI4.3.1. Previous edition receipts below do not qualify this port; a dedicated feature recipe remains required before activation.

# Company Payment Options 0.2.0

> Historical edition: `@b2b/company-payment-options@0.2.0` for Medusa **2.23.0**. Executed component, archive-consumer, HTTP/SQL and browser scenarios and remaining qualification limits are recorded in the compatibility matrix. See [compatibility](docs/compatibility.md) and [installation](docs/installation.md). Historical 2.22.x evidence below remains tied to its original candidate.


Offer named payment agreements to companies, preserve accepted installment schedules and reconcile real native payment movements. Core supplies current company membership and order context. This plugin supplies commercial policy; providers and the host collect money.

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
  { resolve: "@b2b/company-payment-options", options: {} },
],
```


Install a matching Core 0.3.0 archive first or in the same `npm install` command. Bank Transfer 0.2.0 is optional; install and register both its plugin and native provider only when using bank features. A card-only composition does not need it. This plugin auto-registers `b2b_company_payment_options`; do not place a business service inside the native Payment module.

There are no plugin options beyond `{}`. Register real native payment providers in the host and enable them in Regions. The merchant's Conditions de paiement page (`/app/payment-terms`) configures the catalog and templates. A catalog option does not create or enable a provider. Structured schedules and merchant-owned `provider_data` need option-code orchestration; the legacy full-cart provider-only path cannot preserve them.

```sh
npx medusa db:migrate
npx medusa user -e admin@example.test -p 'replace-with-a-local-test-password'
npx medusa build
npx medusa develop
```

For Consignment, run the required constraint installer after migrations and before first use as described above. Follow [installation](docs/installation.md) for all prerequisites and local peer archives, then run a [synthetic use case](docs/use-cases.md). The host owns PostgreSQL, HTTP secrets, native module configuration and real provider setup.

The complete offline reference starts at [docs/index.md](docs/index.md): API and middleware, data, exports, security, operations and release limits. No private workspace, demo server or source monorepo is required.
